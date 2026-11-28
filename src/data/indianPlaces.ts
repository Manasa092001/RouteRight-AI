import { PlaceSuggestion } from '../types';

export const DEFAULT_BIAS_CENTER = { lat: 12.9716, lng: 77.5946 }; // Bengaluru default bias

export const GOOGLE_ANANTA_PLACE: PlaceSuggestion = {
  id: 'in-blr-google-ananta',
  label: 'Google Ananta, Bengaluru',
  full_address: 'Google Ananta, Mahadevapura, Bengaluru, Karnataka, 560037',
  area: 'Mahadevapura',
  city: 'Bengaluru',
  state: 'Karnataka',
  lat: 12.982827,
  lng: 77.691729,
  source: 'confirmed_campus',
};

export const GOOGLE_BAGMANE_PLACE: PlaceSuggestion = {
  id: 'in-blr-google-bagmane',
  label: 'Google Office, Bagmane Tech Park',
  full_address: 'Google Office, Bagmane Tech Park, C V Raman Nagar, Bengaluru, Karnataka, 560093',
  area: 'C V Raman Nagar',
  city: 'Bengaluru',
  state: 'Karnataka',
  lat: 12.978774,
  lng: 77.658857,
  source: 'confirmed_campus',
};

export const DEMO_START_PLACE: PlaceSuggestion = GOOGLE_ANANTA_PLACE;
export const DEMO_DEST_PLACE: PlaceSuggestion = GOOGLE_BAGMANE_PLACE;

/**
 * Offline fallback list of common Indian city areas (Bengaluru, Mumbai, Delhi,
 * Chennai, Hyderabad, Pune) so autocomplete still works without network access.
 */
export const OFFLINE_INDIAN_PLACES: PlaceSuggestion[] = [
  DEMO_START_PLACE,
  DEMO_DEST_PLACE,
  // Bengaluru
  { id: 'in-blr-jpnagar', label: 'J P Nagar', full_address: 'J P Nagar, Bengaluru, Karnataka', area: 'JP Nagar', city: 'Bengaluru', state: 'Karnataka', lat: 12.9063, lng: 77.5857, source: 'offline' },
  { id: 'in-blr-btm', label: 'BTM Layout', full_address: 'BTM Layout, Bengaluru, Karnataka', area: 'BTM Layout', city: 'Bengaluru', state: 'Karnataka', lat: 12.9166, lng: 77.6101, source: 'offline' },
  { id: 'in-blr-koramangala', label: 'Koramangala', full_address: 'Koramangala, Bengaluru, Karnataka', area: 'Koramangala', city: 'Bengaluru', state: 'Karnataka', lat: 12.9352, lng: 77.6245, source: 'offline' },
  { id: 'in-blr-mgroad', label: 'MG Road', full_address: 'MG Road, Bengaluru, Karnataka', area: 'MG Road', city: 'Bengaluru', state: 'Karnataka', lat: 12.9756, lng: 77.6066, source: 'offline' },
  { id: 'in-blr-whitefield', label: 'Whitefield', full_address: 'Whitefield, Bengaluru, Karnataka', area: 'Whitefield', city: 'Bengaluru', state: 'Karnataka', lat: 12.9698, lng: 77.75, source: 'offline' },
  { id: 'in-blr-jayanagar', label: 'Jayanagar', full_address: 'Jayanagar, Bengaluru, Karnataka', area: 'Jayanagar', city: 'Bengaluru', state: 'Karnataka', lat: 12.9299, lng: 77.5824, source: 'offline' },
  { id: 'in-blr-hsr', label: 'HSR Layout', full_address: 'HSR Layout, Bengaluru, Karnataka', area: 'HSR Layout', city: 'Bengaluru', state: 'Karnataka', lat: 12.9121, lng: 77.6446, source: 'offline' },
  // Mumbai
  { id: 'in-bom-city', label: 'Mumbai', full_address: 'Mumbai, Maharashtra', area: 'South Mumbai', city: 'Mumbai', state: 'Maharashtra', lat: 19.076, lng: 72.8777, source: 'offline' },
  { id: 'in-bom-bandra', label: 'Bandra West', full_address: 'Bandra West, Mumbai, Maharashtra', area: 'Bandra', city: 'Mumbai', state: 'Maharashtra', lat: 19.0596, lng: 72.8295, source: 'offline' },
  { id: 'in-bom-andheri', label: 'Andheri East', full_address: 'Andheri East, Mumbai, Maharashtra', area: 'Andheri', city: 'Mumbai', state: 'Maharashtra', lat: 19.1136, lng: 72.8697, source: 'offline' },
  { id: 'in-bom-dadar', label: 'Dadar', full_address: 'Dadar, Mumbai, Maharashtra', area: 'Dadar', city: 'Mumbai', state: 'Maharashtra', lat: 19.0178, lng: 72.8478, source: 'offline' },
  // Pune
  { id: 'in-pnq-city', label: 'Pune', full_address: 'Pune, Maharashtra', area: 'Shivajinagar', city: 'Pune', state: 'Maharashtra', lat: 18.5204, lng: 73.8567, source: 'offline' },
  { id: 'in-pnq-kothrud', label: 'Kothrud', full_address: 'Kothrud, Pune, Maharashtra', area: 'Kothrud', city: 'Pune', state: 'Maharashtra', lat: 18.5074, lng: 73.8077, source: 'offline' },
  { id: 'in-pnq-hinjawadi', label: 'Hinjawadi', full_address: 'Hinjawadi, Pune, Maharashtra', area: 'Hinjawadi', city: 'Pune', state: 'Maharashtra', lat: 18.5913, lng: 73.7389, source: 'offline' },
  // Delhi
  { id: 'in-del-city', label: 'New Delhi', full_address: 'Connaught Place, New Delhi, Delhi', area: 'Connaught Place', city: 'New Delhi', state: 'Delhi', lat: 28.6315, lng: 77.2167, source: 'offline' },
  { id: 'in-del-karolbagh', label: 'Karol Bagh', full_address: 'Karol Bagh, New Delhi, Delhi', area: 'Karol Bagh', city: 'New Delhi', state: 'Delhi', lat: 28.6519, lng: 77.1909, source: 'offline' },
  { id: 'in-del-saket', label: 'Saket', full_address: 'Saket, New Delhi, Delhi', area: 'Saket', city: 'New Delhi', state: 'Delhi', lat: 28.5245, lng: 77.2066, source: 'offline' },
  // Chennai
  { id: 'in-maa-city', label: 'Chennai', full_address: 'Chennai, Tamil Nadu', area: 'Central', city: 'Chennai', state: 'Tamil Nadu', lat: 13.0827, lng: 80.2707, source: 'offline' },
  { id: 'in-maa-tnagar', label: 'T. Nagar', full_address: 'T. Nagar, Chennai, Tamil Nadu', area: 'T. Nagar', city: 'Chennai', state: 'Tamil Nadu', lat: 13.0418, lng: 80.2341, source: 'offline' },
  { id: 'in-maa-adyar', label: 'Adyar', full_address: 'Adyar, Chennai, Tamil Nadu', area: 'Adyar', city: 'Chennai', state: 'Tamil Nadu', lat: 13.0012, lng: 80.2565, source: 'offline' },
  // Hyderabad
  { id: 'in-hyd-city', label: 'Hyderabad', full_address: 'Hyderabad, Telangana', area: 'Banjara Hills', city: 'Hyderabad', state: 'Telangana', lat: 17.385, lng: 78.4867, source: 'offline' },
  { id: 'in-hyd-hitec', label: 'HITEC City', full_address: 'HITEC City, Hyderabad, Telangana', area: 'HITEC City', city: 'Hyderabad', state: 'Telangana', lat: 17.4435, lng: 78.3772, source: 'offline' },
  { id: 'in-hyd-gachibowli', label: 'Gachibowli', full_address: 'Gachibowli, Hyderabad, Telangana', area: 'Gachibowli', city: 'Hyderabad', state: 'Telangana', lat: 17.4401, lng: 78.3489, source: 'offline' },
];

function normalize(text: string): string {
  return text.toLowerCase().replace(/[^a-z0-9]/g, '');
}

function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371;
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export function searchOfflinePlaces(
  query: string,
  biasLat = DEFAULT_BIAS_CENTER.lat,
  biasLng = DEFAULT_BIAS_CENTER.lng,
  limit = 5
): PlaceSuggestion[] {
  const qNorm = normalize(query);
  if (qNorm.length < 2) return [];

  return OFFLINE_INDIAN_PLACES.filter((p) => {
    const haystack = normalize(`${p.label} ${p.area} ${p.city} ${p.state}`);
    return haystack.includes(qNorm);
  })
    .sort((a, b) => {
      const aPrefix = normalize(a.label).startsWith(qNorm) ? 0 : 1;
      const bPrefix = normalize(b.label).startsWith(qNorm) ? 0 : 1;
      if (aPrefix !== bPrefix) return aPrefix - bPrefix;
      return (
        haversineKm(biasLat, biasLng, a.lat, a.lng) -
        haversineKm(biasLat, biasLng, b.lat, b.lng)
      );
    })
    .slice(0, limit);
}
