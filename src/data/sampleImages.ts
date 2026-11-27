/**
 * Purpose: Client-side sample road photograph catalog and browser image preparation utilities.
 * Use cases: Provides one-click photorealistic test images (narrow urban lane, wide highway,
 * damaged rural road, and an indoor non-road photo for rejection testing) and prepares
 * selected local/camera/sample images while preserving exact original image bytes & MIME
 * type whenever within size limits.
 */

import type { AnalyzeRoadRequestImage } from '../../shared/roadTypes';

export type SupportedMimeType = 'image/jpeg' | 'image/png' | 'image/webp';

export interface SampleRoadImage {
  id: string;
  title: string;
  subtitle: string;
  filename: string;
  url: string;
  suggestedRoadLabel: string;
  suggestedAreaContext: string;
  isNonRoadSample?: boolean;
}

export const SAMPLE_ROAD_IMAGES: readonly SampleRoadImage[] = [
  {
    id: 'sample-narrow-lane',
    title: 'Narrow Urban Lane',
    subtitle: 'Parked scooters, overhead wires, tight walls',
    filename: 'narrow-residential-alley.jpg',
    url: '/src/assets/images/sample_narrow_urban_lane_1795769191924.jpg',
    suggestedRoadLabel: 'Old Quarter Market Lane',
    suggestedAreaContext: 'Dense residential street',
  },
  {
    id: 'sample-wide-highway',
    title: 'Wide Multi-Lane Highway',
    subtitle: 'Clear lane markings, smooth asphalt, wide shoulders',
    filename: 'wide-multilane-highway.jpg',
    url: '/src/assets/images/sample_wide_highway_1795774465152.jpg',
    suggestedRoadLabel: 'Interstate Highway Corridor',
    suggestedAreaContext: 'Open multi-lane divided highway',
  },
  {
    id: 'sample-damaged-road',
    title: 'Damaged Rural Road',
    subtitle: 'Flooded potholes, repair cones, gravel edge',
    filename: 'damaged-rural-road.jpg',
    url: '/src/assets/images/sample_damaged_rural_road_1795769192019.jpg',
    suggestedRoadLabel: 'Greenway Connector Road',
    suggestedAreaContext: 'Semi-rural two-lane link',
  },
  {
    id: 'sample-non-road',
    title: 'Non-Road Test Photo',
    subtitle: 'Indoor cafe table (verifies rejection)',
    filename: 'unrelated-cafe-table.jpg',
    url: '/src/assets/images/sample_non_road_cafe_1795769192171.jpg',
    suggestedRoadLabel: 'Unrelated Scene Test',
    suggestedAreaContext: 'Indoor tabletop test',
    isNonRoadSample: true,
  },
] as const;

const VALID_MIME_TYPES = new Set<SupportedMimeType>(['image/jpeg', 'image/png', 'image/webp']);
const MAX_DIRECT_FILE_BYTES = 4 * 1024 * 1024; // Preserve exact original bytes up to 4 MB
const MAX_DOWNSCALE_DIMENSION_PX = 1600;
const THUMBNAIL_MAX_PX = 420;
const JPEG_QUALITY = 0.88;
const THUMBNAIL_QUALITY = 0.72;

/**
 * Normalizes browser-reported MIME strings (e.g. image/jpg -> image/jpeg) into
 * supported MIME types.
 */
function normalizeMimeType(rawType?: string): SupportedMimeType | null {
  const lowered = (rawType ?? '').trim().toLowerCase();
  if (lowered === 'image/jpg') {
    return 'image/jpeg';
  }
  if (VALID_MIME_TYPES.has(lowered as SupportedMimeType)) {
    return lowered as SupportedMimeType;
  }
  return null;
}

/**
 * Reads a Blob verbatim into a base64 data URL without altering its raw image bytes.
 */
function readBlobAsDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') {
        resolve(reader.result);
      } else {
        reject(new Error('Could not read selected image bytes.'));
      }
    };
    reader.onerror = () => reject(new Error('Failed to read selected image file.'));
    reader.readAsDataURL(blob);
  });
}

/**
 * Loads an HTMLImageElement from an object URL or data URL.
 */
function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Could not decode the selected image file.'));
    img.src = src;
  });
}

/**
 * Renders an image onto an offscreen canvas at a bounded maximum dimension.
 */
function renderScaledDataUrl(
  img: HTMLImageElement,
  maxPx: number,
  mimeType: SupportedMimeType,
  quality: number,
): string {
  const scale = Math.min(1, maxPx / Math.max(img.width, img.height, 1));
  const width = Math.max(1, Math.round(img.width * scale));
  const height = Math.max(1, Math.round(img.height * scale));

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Browser canvas context is unavailable for image preparation.');
  }

  ctx.drawImage(img, 0, 0, width, height);
  return canvas.toDataURL(mimeType, quality);
}

/**
 * Creates a compact JPEG thumbnail data URL from an existing image data URL so every
 * analysis card reliably displays the uploaded photograph's thumbnail.
 */
export async function createThumbnailFromDataUrl(dataUrl: string): Promise<string | undefined> {
  try {
    const img = await loadImageElement(dataUrl);
    return renderScaledDataUrl(img, THUMBNAIL_MAX_PX, 'image/jpeg', THUMBNAIL_QUALITY);
  } catch {
    return undefined;
  }
}

/**
 * Prepares a Blob for Gemini multimodal analysis:
 * - Preserves the exact original file bytes and MIME type when <= 4 MB so Gemini
 *   receives the unmodified photograph.
 * - Downscales oversized (> 4 MB) camera captures cleanly to stay within payload limits.
 * - Always generates a separate lightweight thumbnail for UI cards and storage.
 */
export async function prepareImageBlobForAnalysis(blob: Blob): Promise<{
  dataUrl: string;
  thumbnailDataUrl: string;
  mimeType: SupportedMimeType;
}> {
  const declaredMime = normalizeMimeType(blob.type);
  const objectUrl = URL.createObjectURL(blob);

  try {
    const img = await loadImageElement(objectUrl);
    const thumbnailDataUrl = renderScaledDataUrl(img, THUMBNAIL_MAX_PX, 'image/jpeg', THUMBNAIL_QUALITY);

    if (declaredMime && blob.size > 0 && blob.size <= MAX_DIRECT_FILE_BYTES) {
      const rawDataUrl = await readBlobAsDataUrl(blob);
      const dataUrlMimeMatch = rawDataUrl.match(/^data:(image\/(?:jpeg|png|webp));base64,/i);
      const finalMime =
        (dataUrlMimeMatch?.[1].toLowerCase() as SupportedMimeType | undefined) ?? declaredMime;
      return {
        dataUrl: rawDataUrl,
        thumbnailDataUrl,
        mimeType: finalMime,
      };
    }

    const targetMime: SupportedMimeType =
      declaredMime === 'image/webp' ? 'image/webp' : 'image/jpeg';
    const scaledDataUrl = renderScaledDataUrl(
      img,
      MAX_DOWNSCALE_DIMENSION_PX,
      targetMime,
      JPEG_QUALITY,
    );
    return {
      dataUrl: scaledDataUrl,
      thumbnailDataUrl,
      mimeType: targetMime,
    };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

/**
 * Prepares a locally uploaded File into an AnalyzeRoadRequestImage object,
 * preserving its exact image bytes and MIME type whenever within direct upload limits.
 */
export async function prepareUploadedFile(
  file: File,
  source: 'upload' | 'camera' = 'upload',
): Promise<AnalyzeRoadRequestImage> {
  if (file.type && !normalizeMimeType(file.type)) {
    throw new Error(`"${file.name}" is not a supported image type. Use JPEG, PNG, or WebP.`);
  }

  const { dataUrl, thumbnailDataUrl, mimeType } = await prepareImageBlobForAnalysis(file);
  return {
    dataUrl,
    thumbnailDataUrl,
    mimeType,
    label: file.name.slice(0, 110) || 'road-photo.jpg',
    source,
  };
}

/**
 * Loads one of the built-in sample photographs into an AnalyzeRoadRequestImage payload
 * so it passes through the exact same server-side Gemini analysis pipeline as user uploads.
 */
export async function prepareSampleRoadImage(
  sample: SampleRoadImage,
): Promise<AnalyzeRoadRequestImage> {
  const response = await fetch(sample.url);
  if (!response.ok) {
    throw new Error(`Unable to load sample image "${sample.title}".`);
  }
  const blob = await response.blob();
  const { dataUrl, thumbnailDataUrl, mimeType } = await prepareImageBlobForAnalysis(blob);
  return {
    dataUrl,
    thumbnailDataUrl,
    mimeType,
    label: sample.filename,
    source: 'sample',
  };
}
