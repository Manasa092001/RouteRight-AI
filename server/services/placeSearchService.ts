/**
 * Purpose: Intelligent multi-provider place search, address normalization, progressive
 * query fallback, and SSRF-safe Google Maps shared link importer for RouteRight AI 2.0.
 * Use cases: Resolves complex Indian and international addresses (including business parks,
 * revenue/hobli/village qualifiers, postal codes, partial names, and direct coordinates),
 * imports shared Google Maps links securely without scraping HTML pages, and returns
 * multiple ranked candidates for user confirmation — never fabricating coordinates.
 */

import type {
  ImportedMapLinkResponse,
  LatLngPoint,
  PlaceCandidate,
  PlaceSearchResponse,
} from '../../shared/navigationTypes';
import { logInfo, logWarn } from '../utils/logger';

const USER_AGENT = 'RouteRightAI/2.0 (Vehicle-Accessibility-Intelligence-POC)';
const searchCache = new Map<string, { response: PlaceSearchResponse; cachedAt: number }>();
const CACHE_TTL_MS = 1000 * 60 * 30; // 30 minutes

const ALLOWED_MAP_HOSTS = new Set([
  'maps.app.goo.gl',
  'goo.gl',
  'www.google.com',
  'google.com',
  'maps.google.com',
  'www.openstreetmap.org',
  'openstreetmap.org',
]);

/**
 * Parses direct latitude, longitude coordinate pairs (e.g., "12.9912, 77.6951").
 */
export function parseDirectCoordinates(input: string): LatLngPoint | null {
  const match = input
    .trim()
    .match(/^(-?\d{1,2}(?:\.\d+)?)\s*[,;\s]\s*(-?\d{1,3}(?:\.\d+)?)$/);
  if (!match) return null;
  const lat = Number(match[1]);
  const lng = Number(match[2]);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  if (lat < -90 || lat > 90 || lng < -180 || lng > 180) return null;
  return { lat, lng };
}

/**
 * Builds an ordered list of progressively normalized search queries for complex
 * real-world addresses (such as Indian addresses containing Village, Hobli, Taluk,
 * directional city subdivisions, business park names, and PIN/postal codes).
 */
export function buildProgressiveSearchQueries(rawQuery: string): string[] {
  const trimmed = rawQuery.trim().replace(/\s+/g, ' ');
  if (!trimmed) return [];

  const queries: string[] = [];
  const pushUnique = (q: string) => {
    const cleaned = q
      .replace(/\s*,\s*/g, ', ')
      .replace(/(,\s*){2,}/g, ', ')
      .replace(/^,\s*|,\s*$/g, '')
      .replace(/\s+/g, ' ')
      .trim();
    if (cleaned.length >= 2 && !queries.some((e) => e.toLowerCase() === cleaned.toLowerCase())) {
      queries.push(cleaned);
    }
  };

  // 1. Original query
  pushUnique(trimmed);

  // Extract postal code (e.g. 6-digit Indian PIN or 5-digit ZIP)
  const postalMatch = trimmed.match(/\b(\d{5,6})\b/);
  const postalCode = postalMatch?.[1];

  // Clean administrative noise tokens common in Indian & regional addresses
  const stripAdminNoise = (text: string) =>
    text
      .replace(/\b(hobli|taluk|taluka|tehsil|mandal|gram panchayat|village|post office|p\.?o\.?)\b/gi, '')
      .replace(/\bbengaluru\s+(east|west|north|south|urban|rural)\b/gi, 'Bengaluru')
      .replace(/\bbangalore\s+(east|west|north|south|urban|rural)\b/gi, 'Bangalore')
      .replace(/\s+/g, ' ')
      .trim();

  const segments = trimmed
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);

  const cleanedSegments = segments
    .map((s) => stripAdminNoise(s))
    .filter((s) => s.length >= 2);

  // 2. Normalized full address (without Hobli/Village/subdivision noise)
  if (cleanedSegments.length > 0) {
    pushUnique(cleanedSegments.join(', '));
  }

  // Identify city/state/country context from trailing segments
  const cityHint =
    cleanedSegments.find((s) =>
      /\b(bengaluru|bangalore|mumbai|delhi|new delhi|hyderabad|chennai|pune|kolkata|ahmedabad|jaipur|kochi|noida|gurgaon|gurugram)\b/i.test(
        s,
      ),
    ) ?? (cleanedSegments.length >= 2 ? cleanedSegments[cleanedSegments.length - 2] : '');

  const primaryPlace = cleanedSegments[0] ?? '';
  const locality = cleanedSegments.length >= 2 ? cleanedSegments[1] : '';

  // 3. Business / landmark name + locality + city (drops intermediate Hobli/state clutter)
  if (primaryPlace && locality && cityHint && locality.toLowerCase() !== cityHint.toLowerCase()) {
    pushUnique(`${primaryPlace}, ${locality}, ${cityHint}`);
  }

  // 4. Business / landmark name + city
  if (primaryPlace && cityHint && primaryPlace.toLowerCase() !== cityHint.toLowerCase()) {
    pushUnique(`${primaryPlace}, ${cityHint}`);
  }

  // 5. Business / landmark name + postal code
  if (primaryPlace && postalCode) {
    pushUnique(`${primaryPlace}, ${postalCode}`);
  }

  // 6. Locality + city + postal code (actionable area fallback — clearly labelled!)
  if (locality && cityHint) {
    pushUnique(
      postalCode ? `${locality}, ${cityHint}, ${postalCode}` : `${locality}, ${cityHint}`,
    );
  } else if (postalCode && cityHint) {
    pushUnique(`${cityHint} ${postalCode}`);
  }

  return queries.slice(0, 6);
}

/**
 * Queries Photon (Komoot's open, fuzzy OpenStreetMap POI/address search API).
 */
async function searchPhotonOsm(
  query: string,
  biasCoords?: LatLngPoint,
): Promise<PlaceCandidate[]> {
  const params = new URLSearchParams({
    q: query,
    limit: '5',
    lang: 'en',
  });
  if (biasCoords) {
    params.set('lat', String(biasCoords.lat));
    params.set('lon', String(biasCoords.lng));
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);
  try {
    const res = await fetch(`https://photon.komoot.io/api/?${params.toString()}`, {
      headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' },
      signal: controller.signal,
    });
    if (!res.ok) return [];

    const data = (await res.json()) as {
      features?: Array<{
        geometry?: { coordinates?: [number, number] };
        properties?: {
          osm_id?: number;
          name?: string;
          street?: string;
          locality?: string;
          district?: string;
          city?: string;
          state?: string;
          country?: string;
          postcode?: string;
        };
      }>;
    };

    const out: PlaceCandidate[] = [];
    for (const f of data.features ?? []) {
      const coords = f.geometry?.coordinates;
      const p = f.properties;
      if (!coords || coords.length < 2 || !p) continue;
      const name = p.name || p.street || p.locality || p.district || p.city || query;
      const areaParts = [p.locality, p.district, p.city, p.state, p.postcode, p.country].filter(
        Boolean,
      );
      const displayName = [name, ...areaParts.filter((a) => a !== name)].join(', ');
      out.push({
        id: `photon-${p.osm_id ?? `${coords[1].toFixed(5)}-${coords[0].toFixed(5)}`}`,
        name,
        displayName,
        area: areaParts.slice(0, 3).join(', ') || 'OpenStreetMap',
        coordinates: { lat: Number(coords[1]), lng: Number(coords[0]) },
        provider: 'photon_osm',
        matchQuality: 'exact',
        matchedQuery: query,
        postalCode: p.postcode,
      });
    }
    return out;
  } catch (error) {
    logWarn('searchPhotonOsm', 'Photon search request failed', {
      query,
      reason: error instanceof Error ? error.message : String(error),
    });
    return [];
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Queries OpenStreetMap Nominatim with structured addressdetails.
 */
async function searchNominatimOsm(query: string): Promise<PlaceCandidate[]> {
  const params = new URLSearchParams({
    format: 'jsonv2',
    addressdetails: '1',
    limit: '5',
    q: query,
  });

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5500);
  try {
    const res = await fetch(`https://nominatim.openstreetmap.org/search?${params.toString()}`, {
      headers: { 'User-Agent': USER_AGENT, Accept: 'application/json' },
      signal: controller.signal,
    });
    if (!res.ok) return [];

    const items = (await res.json()) as Array<{
      place_id: number;
      display_name: string;
      lat: string;
      lon: string;
      name?: string;
      address?: {
        suburb?: string;
        city?: string;
        state?: string;
        postcode?: string;
        country?: string;
      };
    }>;

    return (items ?? []).map((item) => {
      const parts = item.display_name.split(',').map((s) => s.trim());
      return {
        id: `nom-${item.place_id}`,
        name: item.name || parts[0] || query,
        displayName: item.display_name,
        area: parts.slice(1, 4).join(', ') || 'OpenStreetMap',
        coordinates: { lat: Number(item.lat), lng: Number(item.lon) },
        provider: 'nominatim_osm',
        matchQuality: 'exact',
        matchedQuery: query,
        postalCode: item.address?.postcode,
      };
    });
  } catch (error) {
    logWarn('searchNominatimOsm', 'Nominatim search request failed', {
      query,
      reason: error instanceof Error ? error.message : String(error),
    });
    return [];
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Queries official Google Places Text Search API ONLY when GOOGLE_MAPS_API_KEY is configured.
 * Never activates paid services without authorized credentials.
 */
async function searchGooglePlacesIfAuthorized(query: string): Promise<PlaceCandidate[]> {
  const apiKey = process.env.GOOGLE_MAPS_API_KEY?.trim();
  if (!apiKey) return [];

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);
  try {
    const res = await fetch('https://places.googleapis.com/v1/places:searchText', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Goog-Api-Key': apiKey,
        'X-Goog-FieldMask':
          'places.id,places.displayName,places.formattedAddress,places.location',
      },
      body: JSON.stringify({ textQuery: query, maxResultCount: 5 }),
      signal: controller.signal,
    });
    if (!res.ok) return [];

    const data = (await res.json()) as {
      places?: Array<{
        id: string;
        displayName?: { text?: string };
        formattedAddress?: string;
        location?: { latitude: number; longitude: number };
      }>;
    };

    return (data.places ?? [])
      .filter((p) => p.location)
      .map((p) => ({
        id: `gplaces-${p.id}`,
        name: p.displayName?.text || query,
        displayName: p.formattedAddress || p.displayName?.text || query,
        area: p.formattedAddress || 'Google Places',
        coordinates: { lat: p.location!.latitude, lng: p.location!.longitude },
        provider: 'google_places',
        matchQuality: 'exact',
        matchedQuery: query,
      }));
  } catch {
    return [];
  } finally {
    clearTimeout(timer);
  }
}

function deduplicateCandidates(list: PlaceCandidate[]): PlaceCandidate[] {
  const unique: PlaceCandidate[] = [];
  for (const item of list) {
    const duplicate = unique.some(
      (u) =>
        Math.abs(u.coordinates.lat - item.coordinates.lat) < 0.0004 &&
        Math.abs(u.coordinates.lng - item.coordinates.lng) < 0.0004,
    );
    if (!duplicate) {
      unique.push(item);
    }
  }
  return unique;
}

/**
 * Intelligent place search with address normalization, progressive query fallback,
 * Google Places support (when authorized), and Photon + Nominatim OpenStreetMap search.
 */
export async function searchPlacesIntelligently(
  rawQuery: string,
  biasCoords?: LatLngPoint,
): Promise<PlaceSearchResponse> {
  const trimmed = rawQuery.trim();
  const cacheKey = `${trimmed.toLowerCase()}::${biasCoords ? `${biasCoords.lat.toFixed(2)},${biasCoords.lng.toFixed(2)}` : 'none'}`;
  const cached = searchCache.get(cacheKey);
  if (cached && Date.now() - cached.cachedAt < CACHE_TTL_MS) {
    return cached.response;
  }

  // 1. Direct coordinates input
  const directCoords = parseDirectCoordinates(trimmed);
  if (directCoords) {
    const response: PlaceSearchResponse = {
      query: trimmed,
      normalizedQueriesTried: [trimmed],
      providerUsed: 'coordinates',
      candidates: [
        {
          id: `coords-${directCoords.lat}-${directCoords.lng}`,
          name: `Coordinates (${directCoords.lat.toFixed(5)}, ${directCoords.lng.toFixed(5)})`,
          displayName: `${directCoords.lat.toFixed(5)}, ${directCoords.lng.toFixed(5)}`,
          area: 'User-supplied coordinates',
          coordinates: directCoords,
          provider: 'coordinates',
          matchQuality: 'exact',
          matchedQuery: trimmed,
        },
      ],
    };
    return response;
  }

  // 2. Try Google Places first ONLY if authorized key exists
  const googleResults = await searchGooglePlacesIfAuthorized(trimmed);
  if (googleResults.length > 0) {
    const response: PlaceSearchResponse = {
      query: trimmed,
      normalizedQueriesTried: [trimmed],
      providerUsed: 'google_places',
      candidates: deduplicateCandidates(googleResults).slice(0, 6),
    };
    searchCache.set(cacheKey, { response, cachedAt: Date.now() });
    return response;
  }

  // 3. Progressive normalization & fallback across Photon (fuzzy POI) + Nominatim (OSM)
  const queries = buildProgressiveSearchQueries(trimmed);
  const tried: string[] = [];
  const collected: PlaceCandidate[] = [];
  let usedAreaFallback = false;

  const firstToken = trimmed.split(',')[0]?.trim().toLowerCase() ?? '';

  for (let i = 0; i < queries.length; i++) {
    const q = queries[i];
    tried.push(q);

    // Run Photon and Nominatim in parallel for speed and higher recall
    const [photonHits, nomHits] = await Promise.all([
      searchPhotonOsm(q, biasCoords),
      searchNominatimOsm(q),
    ]);

    const combined = [...photonHits, ...nomHits];
    if (combined.length > 0) {
      const isAreaFallback =
        i > 0 &&
        firstToken.length >= 4 &&
        !q.toLowerCase().includes(firstToken);

      if (isAreaFallback) {
        usedAreaFallback = true;
      }

      for (const hit of combined) {
        collected.push({
          ...hit,
          matchQuality: isAreaFallback ? 'area_fallback' : i === 0 ? 'exact' : 'partial',
        });
      }

      // Stop early once we have strong exact/partial POI matches
      if (!isAreaFallback && collected.length >= 2) {
        break;
      }
      if (collected.length >= 5) {
        break;
      }
    }
  }

  const deduped = deduplicateCandidates(collected).slice(0, 6);
  const response: PlaceSearchResponse = {
    query: trimmed,
    normalizedQueriesTried: tried,
    providerUsed: 'osm_photon_nominatim',
    candidates: deduped,
    fallbackNotice: usedAreaFallback
      ? 'Exact building/business pin was not indexed verbatim in OpenStreetMap. Showing verified locality/postal matches below — select one or click the map to confirm the exact entrance pin.'
      : deduped.length === 0
        ? 'No exact match found on OpenStreetMap. Try a shorter landmark name, nearby street, or click the map to drop a destination pin.'
        : undefined,
  };

  logInfo('searchPlacesIntelligently', 'Completed intelligent place search', {
    query: trimmed,
    queriesTried: tried.length,
    candidatesFound: deduped.length,
    usedAreaFallback,
  });

  if (deduped.length > 0) {
    searchCache.set(cacheKey, { response, cachedAt: Date.now() });
  }
  return response;
}

/**
 * Validates that a URL is HTTPS/HTTP and strictly points to an allowlisted map host
 * (preventing SSRF, localhost/metadata probing, and arbitrary third-party redirects).
 */
export function validateAllowedMapUrl(rawUrl: string): URL {
  let parsed: URL;
  try {
    parsed = new URL(rawUrl.trim());
  } catch {
    throw new Error('Please paste a valid Google Maps or OpenStreetMap link.');
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new Error('Only http/https map links are supported.');
  }
  const host = parsed.hostname.toLowerCase();
  if (!ALLOWED_MAP_HOSTS.has(host)) {
    throw new Error(
      `Unsupported host "${host}". Paste a Google Maps (maps.app.goo.gl, goo.gl/maps, google.com/maps) or OpenStreetMap link.`,
    );
  }
  return parsed;
}

/**
 * Extracts coordinates and/or place names purely from a Google Maps or OpenStreetMap URL
 * without scraping HTML pages or using unauthorized private APIs.
 */
export function extractFromMapUrl(urlString: string): {
  coordinates?: LatLngPoint;
  placeName?: string;
} {
  let parsed: URL;
  try {
    parsed = new URL(urlString);
  } catch {
    return {};
  }

  const decodedUrl = decodeURIComponent(urlString);
  let coordinates: LatLngPoint | undefined;
  let placeName: string | undefined;

  // 1. Exact pin coordinates embedded in Google Maps data parameter (!3dLAT!4dLNG)
  const dataPinMatch = decodedUrl.match(/!3d(-?\d{1,2}\.\d+)!4d(-?\d{1,3}\.\d+)/);
  if (dataPinMatch) {
    coordinates = { lat: Number(dataPinMatch[1]), lng: Number(dataPinMatch[2]) };
  }

  // 2. Viewport / center coordinates (@lat,lng,zoom)
  if (!coordinates) {
    const atMatch = decodedUrl.match(/@(-?\d{1,2}\.\d+),(-?\d{1,3}\.\d+)/);
    if (atMatch) {
      coordinates = { lat: Number(atMatch[1]), lng: Number(atMatch[2]) };
    }
  }

  // 3. OpenStreetMap hash (#map=15/lat/lng) or mlat/mlon
  if (!coordinates) {
    const mlat = parsed.searchParams.get('mlat');
    const mlon = parsed.searchParams.get('mlon');
    if (mlat && mlon && Number.isFinite(Number(mlat)) && Number.isFinite(Number(mlon))) {
      coordinates = { lat: Number(mlat), lng: Number(mlon) };
    } else {
      const osmHash = parsed.hash.match(/map=\d+\/(-?\d{1,2}\.\d+)\/(-?\d{1,3}\.\d+)/);
      if (osmHash) {
        coordinates = { lat: Number(osmHash[1]), lng: Number(osmHash[2]) };
      }
    }
  }

  // 4. Query parameters: q=, query=, destination=, daddr=, ll=
  const qParam =
    parsed.searchParams.get('destination') ||
    parsed.searchParams.get('daddr') ||
    parsed.searchParams.get('q') ||
    parsed.searchParams.get('query') ||
    parsed.searchParams.get('ll');

  if (qParam) {
    const coordFromParam = parseDirectCoordinates(qParam);
    if (coordFromParam) {
      coordinates = coordinates ?? coordFromParam;
    } else if (qParam.trim().length >= 2) {
      placeName = qParam.replace(/\+/g, ' ').trim();
    }
  }

  // 5. Path-based place name (/maps/place/<Place+Name>/...) or directions (/maps/dir/<origin>/<dest>)
  if (!placeName) {
    const placeMatch = parsed.pathname.match(/\/maps\/place\/([^/]+)/i);
    if (placeMatch?.[1]) {
      placeName = decodeURIComponent(placeMatch[1].replace(/\+/g, ' ')).trim();
    } else {
      const dirMatch = parsed.pathname.match(/\/maps\/dir\/[^/]*\/([^/@]+)/i);
      if (dirMatch?.[1]) {
        const candidateDest = decodeURIComponent(dirMatch[1].replace(/\+/g, ' ')).trim();
        const dirCoords = parseDirectCoordinates(candidateDest);
        if (dirCoords) {
          coordinates = coordinates ?? dirCoords;
        } else if (candidateDest.length >= 2) {
          placeName = candidateDest;
        }
      }
    }
  }

  return { coordinates, placeName };
}

/**
 * Safely resolves Google Maps short links (maps.app.goo.gl, goo.gl/maps) by following
 * HTTP 3xx Location headers strictly within the allowlisted host set (no HTML scraping!).
 */
async function resolveShortMapRedirects(initialUrl: URL): Promise<string> {
  let current = initialUrl;
  const maxHops = 3;

  for (let hop = 0; hop < maxHops; hop++) {
    const host = current.hostname.toLowerCase();
    if (host !== 'maps.app.goo.gl' && host !== 'goo.gl') {
      return current.toString();
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 5000);
    try {
      const res = await fetch(current.toString(), {
        method: 'GET',
        redirect: 'manual',
        headers: { 'User-Agent': USER_AGENT },
        signal: controller.signal,
      });

      const locationHeader = res.headers.get('location');
      if (!locationHeader || res.status < 300 || res.status >= 400) {
        return current.toString();
      }

      const nextUrl = new URL(locationHeader, current);
      validateAllowedMapUrl(nextUrl.toString());
      current = nextUrl;
    } catch (error) {
      logWarn('resolveShortMapRedirects', 'Short map link redirect check stopped', {
        host,
        reason: error instanceof Error ? error.message : String(error),
      });
      return current.toString();
    } finally {
      clearTimeout(timer);
    }
  }

  return current.toString();
}

/**
 * Imports a user-pasted Google Maps or OpenStreetMap link securely, extracting
 * coordinates or place names without scraping Google Maps HTML pages.
 */
export async function importSharedMapLink(rawUrl: string): Promise<ImportedMapLinkResponse> {
  const validated = validateAllowedMapUrl(rawUrl);
  const resolvedUrl = await resolveShortMapRedirects(validated);
  const extracted = extractFromMapUrl(resolvedUrl);

  if (extracted.coordinates) {
    const label =
      extracted.placeName ||
      `Imported Pin (${extracted.coordinates.lat.toFixed(5)}, ${extracted.coordinates.lng.toFixed(5)})`;

    return {
      originalUrl: rawUrl.trim(),
      resolvedUrl,
      extractionStatus: 'exact_coordinates',
      extractedPlaceName: extracted.placeName,
      extractedCoordinates: extracted.coordinates,
      candidates: [
        {
          id: `link-${extracted.coordinates.lat.toFixed(5)}-${extracted.coordinates.lng.toFixed(5)}`,
          name: label,
          displayName: extracted.placeName
            ? `${extracted.placeName} (${extracted.coordinates.lat.toFixed(5)}, ${extracted.coordinates.lng.toFixed(5)})`
            : label,
          area: 'Extracted from shared map link',
          coordinates: extracted.coordinates,
          provider: 'google_maps_link',
          matchQuality: 'exact',
          matchedQuery: rawUrl.trim(),
        },
      ],
      message: `Extracted verified coordinates from shared map link${extracted.placeName ? ` for "${extracted.placeName}"` : ''}.`,
    };
  }

  if (extracted.placeName) {
    const search = await searchPlacesIntelligently(extracted.placeName);
    if (search.candidates.length > 0) {
      return {
        originalUrl: rawUrl.trim(),
        resolvedUrl,
        extractionStatus: 'place_candidates',
        extractedPlaceName: extracted.placeName,
        candidates: search.candidates,
        message: `Extracted "${extracted.placeName}" from the shared link. Confirm a matching location below.`,
      };
    }
  }

  return {
    originalUrl: rawUrl.trim(),
    resolvedUrl,
    extractionStatus: 'needs_pin_confirmation',
    extractedPlaceName: extracted.placeName,
    candidates: [],
    message:
      'Could not extract exact coordinates from this link automatically (short link may require browser redirect or lacks embedded coordinates). Please enter the address or click on the map to confirm the destination pin.',
  };
}
