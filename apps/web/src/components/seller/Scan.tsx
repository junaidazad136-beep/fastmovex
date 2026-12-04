'use client';

import { Camera, ScanBarcode, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useT } from '@/lib/i18n/client';

type Source = HTMLVideoElement | ImageBitmap;
interface Detector { detect: (src: Source) => Promise<{ rawValue: string }[]> }
type DetectorCtor = (new (o?: { formats?: string[] }) => Detector) & { getSupportedFormats?: () => Promise<string[]> };
const FORMATS = ['ean_13', 'ean_8', 'upc_a', 'upc_e', 'code_128', 'code_39', 'itf', 'qr_code'];

let detectorPromise: Promise<Detector> | null = null;

/**
 * The browser's own barcode reader where it has one that reads shop barcodes (Chrome on Android); everywhere else
 * (iPhone Safari, Firefox, desktop) zxing in WebAssembly, loaded only when the seller first scans. The .wasm file is
 * served from our own site (public/vendor), never from a CDN.
 */
function getDetector(): Promise<Detector> {
  detectorPromise ??= (async () => {
    const native = typeof window !== 'undefined' && 'BarcodeDetector' in window
      ? (window as unknown as { BarcodeDetector: DetectorCtor }).BarcodeDetector : null;
    if (native) {
      try {
        const have = (await native.getSupportedFormats?.()) ?? [];
        if (have.includes('ean_13')) return new native({ formats: FORMATS.filter((f) => have.includes(f)) });
      } catch { /* fall through to zxing */ }
    }
    const { BarcodeDetector, prepareZXingModule, ZXING_WASM_VERSION } = await import('barcode-detector/ponyfill');
    prepareZXingModule({
      overrides: {
        locateFile: (path: string, prefix: string) =>
          path.endsWith('.wasm') ? `/vendor/zxing_reader-${ZXING_WASM_VERSION}.wasm` : prefix + path,
      },
    });
    return new BarcodeDetector({ formats: FORMATS as never }) as unknown as Detector;
  })();
  detectorPromise.catch(() => { detectorPromise = null; });
  return detectorPromise;
}

/** "Scan" with the phone camera, or from a photo of the barcode. Works on every browser (see getDetector). */
export function ScanButton({ onCode, label }: { onCode: (code: string) => void; label?: string }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  return (
    <>
      <button type="button" className="btn-secondary" onClick={() => { setOpen(true); void getDetector().catch(() => undefined); }} data-testid="scan-open">
        <ScanBarcode className="size-4" aria-hidden />{label ?? t('sc.scan.button')}
      </button>
      {open && <ScanDialog onClose={() => setOpen(false)} onCode={(c) => { setOpen(false); onCode(c); }} />}
    </>
  );
}

function ScanDialog({ onClose, onCode }: { onClose: () => void; onCode: (code: string) => void }) {
  const t = useT();
  const video = useRef<HTMLVideoElement>(null);
  const photo = useRef<HTMLInputElement>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [live, setLive] = useState(false);

  useEffect(() => {
    let stream: MediaStream | null = null;
    let stop = false;
    let frame = 0;
    (async () => {
      if (!navigator.mediaDevices?.getUserMedia) { setError(t('sc.scan.usePhoto')); return; }
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false });
        if (stop || !video.current) return;
        video.current.srcObject = stream;
        await video.current.play();
        const detector = await getDetector();
        if (stop) return;
        setLive(true);
        const tick = async () => {
          if (stop || !video.current) return;
          try {
            if (video.current.readyState >= 2) {
              const found = await detector.detect(video.current);
              const code = found.find((f) => f.rawValue)?.rawValue;
              if (code) { navigator.vibrate?.(60); onCode(code.trim()); return; }
            }
          } catch { /* a frame that could not be read */ }
          frame = window.setTimeout(() => void tick(), 200);
        };
        void tick();
      } catch {
        if (!stop) setError(t('sc.scan.noCamera'));
      }
    })();
    return () => { stop = true; window.clearTimeout(frame); stream?.getTracks().forEach((tr) => tr.stop()); };
  }, [onCode, t]);

  useEffect(() => {
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [onClose]);

  async function fromPhoto(file: File | undefined) {
    if (!file) return;
    setBusy(true); setError('');
    try {
      const [detector, bitmap] = await Promise.all([getDetector(), createImageBitmap(file)]);
      const found = await detector.detect(bitmap);
      bitmap.close();
      const code = found.find((f) => f.rawValue)?.rawValue;
      if (code) onCode(code.trim());
      else setError(t('sc.scan.notFound'));
    } catch {
      setError(t('sc.scan.notFound'));
    } finally {
      setBusy(false);
      if (photo.current) photo.current.value = '';
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4" role="dialog" aria-modal="true" aria-label={t('sc.scan.title')} data-testid="scan-dialog">
      <div className="w-full max-w-md overflow-hidden rounded-2xl bg-white">
        <div className="flex items-center justify-between px-4 py-3">
          <p className="font-semibold">{t('sc.scan.title')}</p>
          <button type="button" onClick={onClose} className="flex size-9 items-center justify-center rounded-full hover:bg-ink-100" aria-label={t('common.close')}><X className="size-5" aria-hidden /></button>
        </div>
        {!error || live ? (
          <div className="relative aspect-[4/3] bg-black">
            <video ref={video} className="size-full object-cover" playsInline muted />
            <div className="pointer-events-none absolute inset-x-8 top-1/2 h-24 -translate-y-1/2 rounded-xl border-2 border-white/90 shadow-[0_0_0_9999px_rgb(0_0_0/0.35)]" aria-hidden />
            {!live && <p className="absolute inset-x-0 bottom-3 text-center text-xs text-white/80">{t('sc.scan.starting')}</p>}
          </div>
        ) : null}
        {error && <p className="px-4 pt-4 text-sm text-danger-600" role="alert" data-testid="scan-error">{error}</p>}
        {(!error || live) && <p className="px-4 py-3 text-center text-sm text-ink-500">{t('sc.scan.hint')}</p>}
        <div className={`px-4 py-3 ${!error || live ? 'border-t border-ink-100' : ''}`}>
          <label className={`btn-secondary w-full justify-center ${busy ? 'pointer-events-none opacity-60' : ''}`}>
            <Camera className="size-4" aria-hidden />{busy ? t('sc.scan.reading') : t('sc.scan.photo')}
            <input ref={photo} type="file" accept="image/*" capture="environment" className="sr-only" onChange={(e) => void fromPhoto(e.target.files?.[0])} data-testid="scan-photo" />
          </label>
        </div>
      </div>
    </div>
  );
}
