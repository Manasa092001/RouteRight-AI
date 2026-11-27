/**
 * Purpose: Live camera capture modal for photographing road conditions on supported devices.
 * Use cases: Opens rear-facing device camera via MediaDevices API, captures high-clarity
 * JPEG frames directly into the Road Scan queue, and degrades gracefully on devices without
 * camera hardware.
 */

import { useEffect, useRef, useState } from 'react';
import { Camera, RefreshCw, X } from 'lucide-react';
import type { AnalyzeRoadRequestImage } from '../../../shared/roadTypes';

interface CameraCaptureModalProps {
  isOpen: boolean;
  onClose: () => void;
  onCapture: (image: AnalyzeRoadRequestImage) => void;
}

/**
 * Renders a live camera viewfinder modal with graceful error handling and one-tap capture.
 */
export function CameraCaptureModal({ isOpen, onClose, onCapture }: CameraCaptureModalProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [facingMode, setFacingMode] = useState<'environment' | 'user'>('environment');
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [isStarting, setIsStarting] = useState(false);

  useEffect(() => {
    if (!isOpen) {
      return;
    }

    let cancelled = false;

    async function startStream(): Promise<void> {
      setIsStarting(true);
      setCameraError(null);

      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        setCameraError(
          'Live camera streaming is not supported in this browser. Use "Upload road photos" or your device camera picker instead.',
        );
        setIsStarting(false);
        return;
      }

      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode: { ideal: facingMode }, width: { ideal: 1280 }, height: { ideal: 960 } },
          audio: false,
        });

        if (cancelled) {
          stream.getTracks().forEach((track) => track.stop());
          return;
        }

        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play();
        }
      } catch (err) {
        if (!cancelled) {
          const reason = err instanceof Error ? err.message : 'Camera access was denied.';
          setCameraError(
            `Unable to open camera (${reason}). Allow camera permission or upload photos from your device storage.`,
          );
        }
      } finally {
        if (!cancelled) {
          setIsStarting(false);
        }
      }
    }

    startStream();

    return () => {
      cancelled = true;
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((track) => track.stop());
        streamRef.current = null;
      }
    };
  }, [isOpen, facingMode]);

  if (!isOpen) {
    return null;
  }

  /**
   * Captures the current video frame onto an offscreen canvas and forwards it to Road Scan.
   */
  function handleTakeSnapshot(): void {
    const video = videoRef.current;
    if (!video || video.videoWidth === 0 || video.videoHeight === 0) {
      return;
    }

    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      return;
    }

    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    const dataUrl = canvas.toDataURL('image/jpeg', 0.88);

    const thumbScale = Math.min(1, 420 / Math.max(canvas.width, canvas.height, 1));
    const thumbCanvas = document.createElement('canvas');
    thumbCanvas.width = Math.max(1, Math.round(canvas.width * thumbScale));
    thumbCanvas.height = Math.max(1, Math.round(canvas.height * thumbScale));
    const thumbCtx = thumbCanvas.getContext('2d');
    let thumbnailDataUrl: string | undefined;
    if (thumbCtx) {
      thumbCtx.drawImage(video, 0, 0, thumbCanvas.width, thumbCanvas.height);
      thumbnailDataUrl = thumbCanvas.toDataURL('image/jpeg', 0.72);
    }

    const timestamp = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

    onCapture({
      dataUrl,
      thumbnailDataUrl,
      mimeType: 'image/jpeg',
      label: `Camera capture (${timestamp})`,
      source: 'camera',
    });
    onClose();
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#040B14]/85 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="camera-modal-title"
    >
      <div className="w-full max-w-xl rounded-xl border border-slate-700/60 bg-[#0D1B2A] overflow-hidden">
        <div className="flex items-center justify-between gap-4 border-b border-slate-700/50 px-5 py-4">
          <h2 id="camera-modal-title" className="text-base font-semibold text-slate-100">
            Capture Road Photograph
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close camera capture"
            className="inline-flex h-9 w-9 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-800 hover:text-slate-100 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          {cameraError ? (
            <div className="rounded-lg border border-amber-500/35 bg-amber-500/[0.08] p-4 text-sm text-amber-200 leading-relaxed">
              {cameraError}
            </div>
          ) : (
            <div className="relative aspect-[4/3] w-full overflow-hidden rounded-lg border border-slate-700/50 bg-[#07111E]">
              <video
                ref={videoRef}
                playsInline
                muted
                className="h-full w-full object-cover"
              />
              {isStarting && (
                <div className="absolute inset-0 flex items-center justify-center bg-[#07111E]/80 text-sm text-slate-300">
                  Opening device camera...
                </div>
              )}
            </div>
          )}

          <p className="text-xs text-slate-400">
            Frame the full lane width, road surface, roadside edges, and any tight turns or obstacles ahead.
          </p>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <button
              type="button"
              onClick={() => setFacingMode((prev) => (prev === 'environment' ? 'user' : 'environment'))}
              disabled={Boolean(cameraError)}
              className="inline-flex items-center gap-2 rounded-lg border border-slate-700 px-3.5 py-2 text-sm text-slate-200 hover:bg-slate-800 disabled:opacity-40 transition-colors whitespace-nowrap"
            >
              <RefreshCw className="w-4 h-4" />
              Switch Camera
            </button>

            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={onClose}
                className="rounded-lg border border-slate-700 px-4 py-2 text-sm text-slate-300 hover:bg-slate-800 transition-colors whitespace-nowrap"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleTakeSnapshot}
                disabled={Boolean(cameraError) || isStarting}
                className="inline-flex items-center gap-2 rounded-lg bg-teal-500 px-4 py-2 text-sm font-semibold text-[#04131C] hover:bg-teal-400 disabled:opacity-40 transition-colors whitespace-nowrap"
              >
                <Camera className="w-4 h-4" />
                Capture Photo
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
