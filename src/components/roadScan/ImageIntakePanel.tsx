/**
 * Purpose: Multi-source road photograph intake panel for RouteRight AI.
 * Use cases: Supports local multi-file drag-and-drop upload, live device camera capture,
 * authorized online road image URL loading, one-click sample photographs, and explicit
 * selection between Independent Roads (default) and Same Road, Multiple Angles analysis modes.
 */

import { useRef, useState, type ChangeEvent, type DragEvent } from 'react';
import { Camera, Check, Globe, Layers, LayoutGrid, Plus, Trash2, Upload } from 'lucide-react';
import type { AnalyzeRoadRequestImage, ScanAnalysisMode } from '../../../shared/roadTypes';
import {
  SAMPLE_ROAD_IMAGES,
  createThumbnailFromDataUrl,
  prepareSampleRoadImage,
  prepareUploadedFile,
  type SampleRoadImage,
} from '../../data/sampleImages';
import { ApiClientError, fetchOnlineRoadImage } from '../../services/apiClient';
import { SafeRoadImage } from '../common/SafeRoadImage';

interface ImageIntakePanelProps {
  queuedImages: AnalyzeRoadRequestImage[];
  maxImages: number;
  analysisMode: ScanAnalysisMode;
  roadLabel: string;
  areaContext: string;
  latitudeInput: string;
  longitudeInput: string;
  isAnalyzing: boolean;
  onAnalysisModeChange: (mode: ScanAnalysisMode) => void;
  onAddImages: (images: AnalyzeRoadRequestImage[]) => void;
  onRemoveImage: (index: number) => void;
  onClearAll: () => void;
  onRoadLabelChange: (value: string) => void;
  onAreaContextChange: (value: string) => void;
  onLatitudeChange: (value: string) => void;
  onLongitudeChange: (value: string) => void;
  onOpenCamera: () => void;
  onAnalyze: () => void;
  onSelectSamplePreset: (sample: SampleRoadImage, prepared: AnalyzeRoadRequestImage) => void;
}

/**
 * Renders the road photo intake workflow with analysis mode controls and zero technical
 * vehicle dimension prompts.
 */
export function ImageIntakePanel({
  queuedImages,
  maxImages,
  analysisMode,
  roadLabel,
  areaContext,
  latitudeInput,
  longitudeInput,
  isAnalyzing,
  onAnalysisModeChange,
  onAddImages,
  onRemoveImage,
  onClearAll,
  onRoadLabelChange,
  onAreaContextChange,
  onLatitudeChange,
  onLongitudeChange,
  onOpenCamera,
  onAnalyze,
  onSelectSamplePreset,
}: ImageIntakePanelProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const mobileCameraInputRef = useRef<HTMLInputElement | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [showUrlInput, setShowUrlInput] = useState(false);
  const [onlineUrl, setOnlineUrl] = useState('');
  const [isFetchingUrl, setIsFetchingUrl] = useState(false);
  const [loadingSampleId, setLoadingSampleId] = useState<string | null>(null);
  const [intakeError, setIntakeError] = useState<string | null>(null);

  const remainingSlots = Math.max(0, maxImages - queuedImages.length);

  /**
   * Processes one or more selected File objects and adds them to the analysis queue.
   */
  async function handleFileList(
    files: FileList | null,
    source: 'upload' | 'camera' = 'upload',
  ): Promise<void> {
    if (!files || files.length === 0) {
      return;
    }
    setIntakeError(null);

    if (remainingSlots <= 0) {
      setIntakeError(`You can include up to ${maxImages} photographs in a single scan.`);
      return;
    }

    const slice = Array.from(files).slice(0, remainingSlots);
    const prepared: AnalyzeRoadRequestImage[] = [];

    for (const file of slice) {
      try {
        prepared.push(await prepareUploadedFile(file, source));
      } catch (err) {
        setIntakeError(err instanceof Error ? err.message : 'Unable to read selected image.');
      }
    }

    if (prepared.length > 0) {
      onAddImages(prepared);
    }
  }

  /**
   * Handles native file input change events.
   */
  async function handleInputChange(
    event: ChangeEvent<HTMLInputElement>,
    source: 'upload' | 'camera',
  ): Promise<void> {
    await handleFileList(event.target.files, source);
    event.target.value = '';
  }

  /**
   * Handles drag-and-drop file selection on the upload surface.
   */
  async function handleDrop(event: DragEvent<HTMLDivElement>): Promise<void> {
    event.preventDefault();
    setIsDragging(false);
    await handleFileList(event.dataTransfer.files, 'upload');
  }

  /**
   * Loads an authorized online road photograph via the SSRF-protected backend route
   * and generates a compact client thumbnail for result card previews.
   */
  async function handleFetchOnlineUrl(): Promise<void> {
    if (!onlineUrl.trim()) {
      setIntakeError('Enter an authorized public road image URL (JPEG, PNG, or WebP).');
      return;
    }
    if (remainingSlots <= 0) {
      setIntakeError(`Remove a photo before adding another (maximum ${maxImages}).`);
      return;
    }

    setIntakeError(null);
    setIsFetchingUrl(true);
    try {
      const fetched = await fetchOnlineRoadImage(onlineUrl.trim());
      const thumbnailDataUrl = await createThumbnailFromDataUrl(fetched.dataUrl);
      onAddImages([
        {
          dataUrl: fetched.dataUrl,
          thumbnailDataUrl,
          mimeType: fetched.mimeType,
          label: fetched.label,
          source: 'online_url',
        },
      ]);
      setOnlineUrl('');
      setShowUrlInput(false);
    } catch (err) {
      setIntakeError(
        err instanceof ApiClientError
          ? err.message
          : 'Could not load that online road image URL.',
      );
    } finally {
      setIsFetchingUrl(false);
    }
  }

  /**
   * Loads a built-in test photograph and adds it into the analysis queue (or removes it
   * if already queued) so users can test single or multi-photo comparisons effortlessly.
   */
  async function handleToggleSample(sample: SampleRoadImage): Promise<void> {
    setIntakeError(null);
    const existingIndex = queuedImages.findIndex(
      (img) => img.source === 'sample' && img.label === sample.filename,
    );
    if (existingIndex !== -1) {
      onRemoveImage(existingIndex);
      return;
    }

    if (remainingSlots <= 0) {
      setIntakeError(`Remove a photo before adding another (maximum ${maxImages}).`);
      return;
    }

    setLoadingSampleId(sample.id);
    try {
      const prepared = await prepareSampleRoadImage(sample);
      onSelectSamplePreset(sample, prepared);
    } catch (err) {
      setIntakeError(err instanceof Error ? err.message : 'Failed to load sample image.');
    } finally {
      setLoadingSampleId(null);
    }
  }

  const analyzeButtonLabel = (() => {
    if (isAnalyzing) {
      if (queuedImages.length > 1 && analysisMode === 'independent') {
        return `Analyzing ${queuedImages.length} Photos Independently...`;
      }
      return 'Analyzing Road Photos...';
    }
    if (queuedImages.length <= 1) {
      return 'Analyze Road Photo';
    }
    return analysisMode === 'independent'
      ? `Analyze ${queuedImages.length} Photos Independently`
      : `Analyze ${queuedImages.length} Angles Together`;
  })();

  return (
    <section
      aria-label="Road photograph intake"
      className="rounded-xl border border-slate-700/50 bg-[#0D1B2A] p-5 sm:p-6 space-y-6"
    >
      <div className="space-y-1.5">
        <h2 className="text-lg font-semibold text-slate-100">Upload or Capture Road Photos</h2>
        <p className="text-sm text-slate-400 leading-relaxed">
          Add 1 to {maxImages} photographs. By default, every photo is analyzed independently with
          its own vehicle suitability card and side-by-side comparison table — no technical vehicle
          dimensions needed.
        </p>
      </div>

      {/* Analysis Mode Selector */}
      <div className="space-y-2.5" role="radiogroup" aria-label="Road photograph analysis mode">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <span className="text-xs font-semibold uppercase tracking-wider text-slate-300">
            Analysis Mode
          </span>
          <span className="text-xs text-slate-400">
            Independent analysis is active by default
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <button
            type="button"
            role="radio"
            aria-checked={analysisMode === 'independent'}
            disabled={isAnalyzing}
            data-testid="mode-independent"
            onClick={() => onAnalysisModeChange('independent')}
            className={`flex items-start gap-3 rounded-xl border p-3.5 text-left transition-colors disabled:opacity-50 ${
              analysisMode === 'independent'
                ? 'border-teal-400 bg-teal-500/10'
                : 'border-slate-700/60 bg-[#081423] hover:border-slate-500'
            }`}
          >
            <div
              className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border ${
                analysisMode === 'independent'
                  ? 'border-teal-400/50 bg-teal-500/15 text-teal-300'
                  : 'border-slate-700 bg-[#0D1B2A] text-slate-400'
              }`}
            >
              <LayoutGrid className="w-4 h-4" aria-hidden="true" />
            </div>
            <div className="space-y-0.5 min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-sm font-semibold text-slate-100">Independent Roads</span>
                <span className="text-[11px] font-medium text-teal-300">(Default)</span>
              </div>
              <p className="text-xs text-slate-400 leading-relaxed">
                Analyze each uploaded photograph separately and compare all six vehicles side by side.
              </p>
            </div>
          </button>

          <button
            type="button"
            role="radio"
            aria-checked={analysisMode === 'combined'}
            disabled={isAnalyzing}
            data-testid="mode-combined"
            onClick={() => onAnalysisModeChange('combined')}
            className={`flex items-start gap-3 rounded-xl border p-3.5 text-left transition-colors disabled:opacity-50 ${
              analysisMode === 'combined'
                ? 'border-teal-400 bg-teal-500/10'
                : 'border-slate-700/60 bg-[#081423] hover:border-slate-500'
            }`}
          >
            <div
              className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border ${
                analysisMode === 'combined'
                  ? 'border-teal-400/50 bg-teal-500/15 text-teal-300'
                  : 'border-slate-700 bg-[#0D1B2A] text-slate-400'
              }`}
            >
              <Layers className="w-4 h-4" aria-hidden="true" />
            </div>
            <div className="space-y-0.5 min-w-0">
              <div className="text-sm font-semibold text-slate-100">
                Same Road, Multiple Angles
              </div>
              <p className="text-xs text-slate-400 leading-relaxed">
                Combine multiple views of the exact same road segment into one unified assessment.
              </p>
            </div>
          </button>
        </div>
      </div>

      {/* Hidden inputs for local storage and direct mobile camera fallback */}
      <input
        ref={fileInputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        multiple
        onChange={(e) => handleInputChange(e, 'upload')}
        className="sr-only"
        aria-label="Upload road photographs from storage"
      />
      <input
        ref={mobileCameraInputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        capture="environment"
        onChange={(e) => handleInputChange(e, 'camera')}
        className="sr-only"
        aria-label="Capture road photograph from mobile camera"
      />

      {/* Primary Dropzone */}
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setIsDragging(true);
        }}
        onDragLeave={() => setIsDragging(false)}
        onDrop={handleDrop}
        className={`rounded-xl border border-dashed p-6 transition-colors text-center ${
          isDragging
            ? 'border-teal-400 bg-teal-500/10'
            : 'border-slate-600/70 bg-[#081423] hover:border-slate-500'
        }`}
      >
        <div className="mx-auto flex max-w-xl flex-col items-center gap-3.5">
          <div className="flex h-12 w-12 items-center justify-center rounded-lg border border-slate-700/70 bg-[#0D1B2A] text-teal-400">
            <Upload className="w-5 h-5" aria-hidden="true" />
          </div>
          <div className="space-y-1">
            <p className="text-sm font-medium text-slate-100">
              Drop road photographs here, or choose from your device
            </p>
            <p className="text-xs text-slate-400">
              JPEG, PNG, or WebP · Up to {maxImages} photos per scan · Unrelated non-road photos are rejected automatically
            </p>
          </div>

          <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={remainingSlots === 0 || isAnalyzing}
              className="inline-flex min-h-[40px] items-center gap-2 rounded-lg bg-slate-100 px-4 py-2 text-sm font-semibold text-[#07111E] hover:bg-white disabled:opacity-40 transition-colors whitespace-nowrap"
            >
              <Plus className="w-4 h-4" aria-hidden="true" />
              Browse Photos
            </button>

            <button
              type="button"
              onClick={onOpenCamera}
              disabled={remainingSlots === 0 || isAnalyzing}
              className="inline-flex min-h-[40px] items-center gap-2 rounded-lg border border-slate-600/80 bg-[#0D1B2A] px-4 py-2 text-sm font-medium text-slate-100 hover:bg-slate-800 disabled:opacity-40 transition-colors whitespace-nowrap"
            >
              <Camera className="w-4 h-4 text-teal-400" aria-hidden="true" />
              Use Camera
            </button>

            <button
              type="button"
              onClick={() => setShowUrlInput((prev) => !prev)}
              disabled={remainingSlots === 0 || isAnalyzing}
              className="inline-flex min-h-[40px] items-center gap-2 rounded-lg border border-slate-700/80 px-3.5 py-2 text-sm font-medium text-slate-300 hover:bg-slate-800/80 hover:text-slate-100 disabled:opacity-40 transition-colors whitespace-nowrap"
            >
              <Globe className="w-4 h-4" aria-hidden="true" />
              Online Image URL
            </button>
          </div>
        </div>
      </div>

      {/* Optional Authorized Online Road Image URL Input */}
      {showUrlInput && (
        <div className="rounded-lg border border-slate-700/60 bg-[#081423] p-4 space-y-3">
          <div className="flex items-center justify-between gap-2">
            <label htmlFor="online-road-image-url" className="text-xs font-medium text-slate-200">
              Authorized public road image URL
            </label>
            <span className="text-xs text-slate-500">HTTPS direct image link</span>
          </div>
          <div className="flex flex-col sm:flex-row gap-2.5">
            <input
              id="online-road-image-url"
              type="url"
              value={onlineUrl}
              onChange={(e) => setOnlineUrl(e.target.value)}
              placeholder="https://example.org/roads/street-view.jpg"
              className="flex-1 rounded-lg border border-slate-700 bg-[#0D1B2A] px-3.5 py-2 text-sm text-slate-100 placeholder:text-slate-500"
            />
            <button
              type="button"
              onClick={handleFetchOnlineUrl}
              disabled={isFetchingUrl}
              className="inline-flex min-h-[40px] items-center justify-center rounded-lg border border-teal-500/50 bg-teal-500/15 px-4 py-2 text-sm font-medium text-teal-300 hover:bg-teal-500/25 disabled:opacity-50 transition-colors whitespace-nowrap"
            >
              {isFetchingUrl ? 'Loading...' : 'Add Image'}
            </button>
          </div>
        </div>
      )}

      {intakeError && (
        <div
          role="alert"
          className="rounded-lg border border-rose-500/40 bg-rose-500/10 px-4 py-3 text-sm text-rose-200"
        >
          {intakeError}
        </div>
      )}

      {/* Queued Photographs Grid */}
      {queuedImages.length > 0 && (
        <div className="space-y-3 border-t border-slate-800/80 pt-5">
          <div className="flex items-center justify-between gap-4">
            <span className="text-sm font-medium text-slate-200 tabular-nums">
              Selected photographs ({queuedImages.length} / {maxImages})
            </span>
            <button
              type="button"
              onClick={onClearAll}
              disabled={isAnalyzing}
              className="text-xs font-medium text-slate-400 hover:text-rose-300 transition-colors whitespace-nowrap"
            >
              Clear all
            </button>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3" data-testid="queued-images-grid">
            {queuedImages.map((img, index) => (
              <div
                key={`${img.label}-${index}`}
                className="group relative overflow-hidden rounded-lg border border-slate-700/60 bg-[#081423]"
              >
                <div className="aspect-[4/3] w-full overflow-hidden">
                  <SafeRoadImage
                    src={img.thumbnailDataUrl || img.dataUrl}
                    alt={`Road photo ${index + 1}: ${img.label}`}
                    className="h-full w-full object-cover"
                  />
                </div>
                <div className="flex items-center justify-between gap-2 px-2.5 py-2">
                  <div className="min-w-0">
                    <div className="truncate text-xs font-medium text-slate-200" title={img.label}>
                      {img.label}
                    </div>
                    <div className="text-[10px] font-mono text-slate-500">{img.mimeType}</div>
                  </div>
                  <button
                    type="button"
                    onClick={() => onRemoveImage(index)}
                    disabled={isAnalyzing}
                    aria-label={`Remove ${img.label}`}
                    className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-slate-400 hover:bg-rose-500/15 hover:text-rose-300 transition-colors"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Optional Plain-Language Context Fields */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 border-t border-slate-800/80 pt-5">
        <div className="space-y-1.5">
          <label htmlFor="scan-road-label" className="block text-xs font-medium text-slate-300">
            Road name or batch label (optional)
          </label>
          <input
            id="scan-road-label"
            type="text"
            value={roadLabel}
            onChange={(e) => onRoadLabelChange(e.target.value)}
            placeholder="e.g., Station Back Lane"
            maxLength={120}
            className="w-full rounded-lg border border-slate-700/80 bg-[#081423] px-3.5 py-2.5 text-sm text-slate-100 placeholder:text-slate-500"
          />
        </div>
        <div className="space-y-1.5">
          <label htmlFor="scan-area-context" className="block text-xs font-medium text-slate-300">
            Area or time context (optional)
          </label>
          <input
            id="scan-area-context"
            type="text"
            value={areaContext}
            onChange={(e) => onAreaContextChange(e.target.value)}
            placeholder="e.g., Old Market, morning traffic"
            maxLength={180}
            className="w-full rounded-lg border border-slate-700/80 bg-[#081423] px-3.5 py-2.5 text-sm text-slate-100 placeholder:text-slate-500"
          />
        </div>
        <div className="space-y-1.5">
          <label htmlFor="scan-latitude" className="block text-xs font-medium text-slate-300">
            Latitude (optional, only if known)
          </label>
          <input
            id="scan-latitude"
            type="text"
            inputMode="decimal"
            value={latitudeInput}
            onChange={(e) => onLatitudeChange(e.target.value)}
            placeholder="e.g., 12.9716 (never inferred)"
            maxLength={24}
            className="w-full rounded-lg border border-slate-700/80 bg-[#081423] px-3.5 py-2.5 text-sm font-mono text-slate-100 placeholder:text-slate-500"
          />
        </div>
        <div className="space-y-1.5">
          <label htmlFor="scan-longitude" className="block text-xs font-medium text-slate-300">
            Longitude (optional, only if known)
          </label>
          <input
            id="scan-longitude"
            type="text"
            inputMode="decimal"
            value={longitudeInput}
            onChange={(e) => onLongitudeChange(e.target.value)}
            placeholder="e.g., 77.5946 (never inferred)"
            maxLength={24}
            className="w-full rounded-lg border border-slate-700/80 bg-[#081423] px-3.5 py-2.5 text-sm font-mono text-slate-100 placeholder:text-slate-500"
          />
        </div>
      </div>

      {/* Primary Action */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pt-1">
        <p className="text-xs text-slate-400">
          {analysisMode === 'independent'
            ? 'Each photograph is sent with its own verified bytes and cached by unique SHA-256 hash + model + prompt version.'
            : 'All selected photographs will be sent together as multiple angles of one road segment.'}
        </p>
        <button
          type="button"
          onClick={onAnalyze}
          disabled={queuedImages.length === 0 || isAnalyzing}
          data-testid="analyze-button"
          className="inline-flex min-h-[44px] items-center justify-center gap-2 rounded-lg bg-teal-500 px-6 py-2.5 text-sm font-semibold text-[#04131C] hover:bg-teal-400 disabled:cursor-not-allowed disabled:opacity-45 transition-colors whitespace-nowrap"
        >
          {analyzeButtonLabel}
        </button>
      </div>

      {/* Built-In Test Road Photographs */}
      <div className="border-t border-slate-800/80 pt-5 space-y-3">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h3 className="text-sm font-semibold text-slate-200">Try Sample Photographs</h3>
          <span className="text-xs text-slate-400">
            Select one or multiple real test images to queue for live Gemini analysis
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {SAMPLE_ROAD_IMAGES.map((sample) => {
            const isQueued = queuedImages.some(
              (img) => img.source === 'sample' && img.label === sample.filename,
            );
            return (
              <button
                key={sample.id}
                type="button"
                data-testid={`sample-btn-${sample.id}`}
                onClick={() => handleToggleSample(sample)}
                disabled={loadingSampleId !== null || isAnalyzing}
                aria-pressed={isQueued}
                className={`group flex flex-col overflow-hidden rounded-lg border text-left transition-colors disabled:opacity-50 ${
                  isQueued
                    ? 'border-teal-400 bg-teal-500/10'
                    : 'border-slate-700/60 bg-[#081423] hover:border-teal-400/60'
                }`}
              >
                <div className="relative aspect-[4/3] w-full overflow-hidden">
                  <SafeRoadImage
                    src={sample.url}
                    alt={sample.title}
                    className="h-full w-full object-cover transition-transform duration-200 group-hover:scale-[1.03]"
                  />
                  {isQueued && (
                    <div className="absolute right-2 top-2 inline-flex items-center gap-1 rounded-md bg-teal-500 px-2 py-0.5 text-[11px] font-semibold text-[#04131C]">
                      <Check className="w-3 h-3" aria-hidden="true" />
                      Selected
                    </div>
                  )}
                </div>
                <div className="p-3 space-y-0.5">
                  <div className="text-sm font-medium text-slate-100">
                    {loadingSampleId === sample.id ? 'Loading photo...' : sample.title}
                  </div>
                  <div className="text-xs text-slate-400 line-clamp-2">{sample.subtitle}</div>
                </div>
              </button>
            );
          })}
        </div>
      </div>
    </section>
  );
}
