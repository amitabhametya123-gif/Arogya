import { useCallback, useEffect, useRef, useState, type ChangeEvent } from 'react';
import { BrowserMultiFormatReader, type IScannerControls } from '@zxing/browser';
import { Camera, ImagePlus, Keyboard, ShieldAlert, X } from 'lucide-react';
import { Button, Card } from '../ui/index.js';

type ScannerPhase = 'idle' | 'explaining' | 'starting' | 'scanning' | 'denied' | 'insecure' | 'error';

export interface BarcodeScannerProps {
  onScan: (barcode: string) => void;
  onManualFallback: () => void;
  onGalleryFallbackFile?: (file: File) => void;
}

export function BarcodeScanner({
  onScan,
  onManualFallback,
  onGalleryFallbackFile,
}: BarcodeScannerProps) {
  const [phase, setPhase] = useState<ScannerPhase>('idle');
  const [statusNote, setStatusNote] = useState<string | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const controlsRef = useRef<IScannerControls | null>(null);
  const galleryInputRef = useRef<HTMLInputElement | null>(null);
  const handledRef = useRef(false);
  const activeRef = useRef(false);

  const stopCamera = useCallback(() => {
    activeRef.current = false;
    try {
      controlsRef.current?.stop();
    } catch {
      // ignore stop errors
    }
    controlsRef.current = null;

    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) {
        try {
          track.stop();
        } catch {
          // ignore track errors
        }
      }
      streamRef.current = null;
    }

    if (videoRef.current) {
      try {
        videoRef.current.pause();
        videoRef.current.srcObject = null;
      } catch {
        // ignore video cleanup errors
      }
    }
  }, []);

  // Stop camera immediately on unmount, tab hide, or page navigation
  useEffect(() => {
    const onVisibilityChange = () => {
      if (document.hidden && activeRef.current) {
        stopCamera();
        setPhase('idle');
      }
    };
    const onPageHide = () => stopCamera();

    document.addEventListener('visibilitychange', onVisibilityChange);
    window.addEventListener('pagehide', onPageHide);
    return () => {
      document.removeEventListener('visibilitychange', onVisibilityChange);
      window.removeEventListener('pagehide', onPageHide);
      stopCamera();
    };
  }, [stopCamera]);

  const startCameraFromTap = async () => {
    setStatusNote(null);
    handledRef.current = false;

    if (
      typeof window !== 'undefined' &&
      !window.isSecureContext &&
      !['localhost', '127.0.0.1'].includes(window.location.hostname)
    ) {
      setPhase('insecure');
      return;
    }

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setPhase('error');
      setStatusNote(
        'Camera API is not available in this browser. Try Safari on iPhone or Chrome on Android, or use the fallbacks below.'
      );
      return;
    }

    // Enter scanning phase so <video> is mounted synchronously for iOS Safari
    setPhase('starting');
    activeRef.current = true;

    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: { ideal: 'environment' },
          width: { ideal: 1280 },
          height: { ideal: 720 },
        },
        audio: false,
      });

      if (!activeRef.current) {
        stream.getTracks().forEach((t) => t.stop());
        return;
      }

      streamRef.current = stream;

      // Wait a tick if video element isn't ready yet
      const videoEl = videoRef.current;
      if (!videoEl) {
        stopCamera();
        setPhase('error');
        setStatusNote('Could not initialize camera preview. Please try again.');
        return;
      }

      // iOS Safari requires playsInline + muted + explicit play()
      videoEl.setAttribute('playsinline', 'true');
      videoEl.setAttribute('muted', 'true');
      videoEl.muted = true;
      videoEl.playsInline = true;
      videoEl.srcObject = stream;
      await videoEl.play().catch(() => {});

      setPhase('scanning');

      const reader = new BrowserMultiFormatReader();
      const controls = await reader.decodeFromStream(stream, videoEl, (result) => {
        if (!result || handledRef.current) return;
        const raw = result.getText().replace(/[^0-9]/g, '');
        if (raw.length >= 8 && raw.length <= 14) {
          handledRef.current = true;
          stopCamera();
          setPhase('idle');
          onScan(raw);
        }
      });

      if (!activeRef.current) {
        controls.stop();
        return;
      }
      controlsRef.current = controls;
    } catch (err) {
      stopCamera();
      const name = err instanceof DOMException ? err.name : '';
      if (name === 'NotAllowedError' || name === 'PermissionDeniedError' || name === 'SecurityError') {
        setPhase('denied');
      } else {
        setPhase('error');
        setStatusNote(
          'Could not open the rear camera. Make sure no other app is using it, or use one of the fallback options below.'
        );
      }
    }
  };

  const handleGalleryPick = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setStatusNote('Checking photo for a barcode…');
    const url = URL.createObjectURL(file);
    try {
      const reader = new BrowserMultiFormatReader();
      const result = await reader.decodeFromImageUrl(url);
      const raw = result.getText().replace(/[^0-9]/g, '');
      if (raw.length >= 8 && raw.length <= 14) {
        setStatusNote(null);
        setPhase('idle');
        onScan(raw);
        return;
      }
    } catch {
      // No barcode found in image — fall back to product photo upload if handler provided
    } finally {
      URL.revokeObjectURL(url);
    }

    if (onGalleryFallbackFile) {
      setStatusNote(null);
      setPhase('idle');
      onGalleryFallbackFile(file);
    } else {
      setStatusNote('No barcode detected in that photo. Try a closer, clearer shot or type it manually.');
    }
  };

  const FallbackActions = () => (
    <div className="flex flex-col gap-2.5 sm:flex-row">
      <Button
        type="button"
        variant="outline"
        className="min-h-[44px] flex-1"
        onClick={() => galleryInputRef.current?.click()}
      >
        <ImagePlus className="h-4 w-4" aria-hidden="true" />
        Upload from gallery
      </Button>
      <Button
        type="button"
        variant="outline"
        className="min-h-[44px] flex-1"
        onClick={() => {
          stopCamera();
          setPhase('idle');
          onManualFallback();
        }}
      >
        <Keyboard className="h-4 w-4" aria-hidden="true" />
        Type barcode manually
      </Button>
    </div>
  );

  return (
    <div className="space-y-3">
      <input
        ref={galleryInputRef}
        type="file"
        accept="image/*"
        onChange={handleGalleryPick}
        className="sr-only"
        aria-label="Upload barcode photo from gallery"
      />

      {phase === 'idle' ? (
        <Button
          type="button"
          size="lg"
          className="min-h-[48px] w-full"
          onClick={() => {
            setStatusNote(null);
            setPhase('explaining');
          }}
        >
          <Camera className="h-5 w-5" aria-hidden="true" />
          Scan barcode with camera
        </Button>
      ) : null}

      {phase === 'explaining' ? (
        <Card className="space-y-4 border-mint-300/70 bg-mint-50/40 p-4 sm:p-5">
          <div className="flex items-start gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-forest-700 text-white">
              <Camera className="h-5 w-5" aria-hidden="true" />
            </span>
            <div>
              <h3 className="text-sm font-semibold text-forest-900">
                Why we need camera access
              </h3>
              <p className="mt-1 text-xs leading-relaxed text-ink-muted">
                AROGYA uses your rear camera to read product barcodes right from the package. Video is scanned locally on your phone and stops immediately once a barcode is found.
              </p>
            </div>
          </div>
          <div className="flex flex-col gap-2 sm:flex-row">
            <Button
              type="button"
              className="min-h-[44px] flex-1"
              onClick={startCameraFromTap}
            >
              Allow camera &amp; scan
            </Button>
            <Button
              type="button"
              variant="outline"
              className="min-h-[44px]"
              onClick={() => setPhase('idle')}
            >
              Cancel
            </Button>
          </div>
        </Card>
      ) : null}

      {phase === 'starting' || phase === 'scanning' ? (
        <div className="relative overflow-hidden rounded-2xl border border-line bg-black">
          <video
            ref={videoRef}
            playsInline
            muted
            autoPlay
            className="h-[260px] w-full object-cover sm:h-[320px]"
          />
          {/* Aiming reticle overlay */}
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center p-6">
            <div className="relative h-28 w-full max-w-[260px] rounded-xl border-2 border-mint-300 shadow-[0_0_0_9999px_rgba(0,0,0,0.45)]">
              <div className="scan-sweep-line absolute inset-x-2 top-0 h-0.5 rounded-full bg-mint-300" />
            </div>
          </div>
          <div className="flex items-center justify-between gap-3 bg-surface px-4 py-3 text-xs text-ink-muted">
            <span>
              {phase === 'starting'
                ? 'Opening rear camera…'
                : 'Point the camera at the barcode'}
            </span>
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="min-h-[40px]"
              onClick={() => {
                stopCamera();
                setPhase('idle');
              }}
            >
              <X className="h-4 w-4" aria-hidden="true" />
              Stop
            </Button>
          </div>
        </div>
      ) : null}

      {phase === 'denied' ? (
        <Card className="space-y-3 border-caution/70 bg-caution-bg p-4 text-xs text-caution-ink">
          <div className="flex items-start gap-2.5">
            <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <div className="space-y-1.5">
              <p className="font-semibold">Camera permission was denied</p>
              <p>To enable barcode scanning:</p>
              <ul className="list-disc space-y-1 pl-4">
                <li>
                  <strong>iPhone (Safari):</strong> Tap <strong>aA</strong> in the address bar → Website Settings → Camera → <strong>Allow</strong> (or open Settings → Safari → Camera).
                </li>
                <li>
                  <strong>Android (Chrome):</strong> Tap the icon next to the address bar → Permissions → Camera → <strong>Allow</strong>.
                </li>
              </ul>
            </div>
          </div>
          <FallbackActions />
        </Card>
      ) : null}

      {phase === 'insecure' ? (
        <Card className="space-y-3 border-caution/70 bg-caution-bg p-4 text-xs text-caution-ink">
          <div className="flex items-start gap-2.5">
            <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <div>
              <p className="font-semibold">HTTPS required for camera scanning</p>
              <p className="mt-1">
                Phone browsers block camera access on plain HTTP links (except <span className="font-mono">localhost</span>). Open AROGYA over <strong>HTTPS</strong> to scan live, or use a fallback option below.
              </p>
            </div>
          </div>
          <FallbackActions />
        </Card>
      ) : null}

      {phase === 'error' ? (
        <Card className="space-y-3 border-danger/30 bg-danger-bg p-4 text-xs text-danger-ink">
          <p className="font-semibold">{statusNote ?? 'Camera could not start.'}</p>
          <FallbackActions />
        </Card>
      ) : null}

      {statusNote && phase !== 'error' ? (
        <p className="text-xs text-ink-muted">{statusNote}</p>
      ) : null}
    </div>
  );
}
