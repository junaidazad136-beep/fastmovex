'use client';

import { ScanBarcode, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useT } from '@/lib/i18n/client';

interface Detector { detect: (src: HTMLVideoElement) => Promise<{ rawValue: string }[]> }
type DetectorCtor = new (o?: { formats?: string[] }) => Detector;
const FORMATS = ['ean_13', 'ean_8', 'upc_a', 'upc_e', 'code_128', 'code_39', 'itf', 'qr_code'];

function detectorCtor(): DetectorCtor | null {
  return typeof window !== 'undefined' && 'BarcodeDetector' in window ? (window as unknown as { BarcodeDetector: DetectorCtor }).BarcodeDetector : null;
}

/**
 * "Scan" with the phone camera, using the browser's own barcode reader (Chrome on Android, and other browsers that
 * have one). Where there is none the button is not shown: a USB/Bluetooth scanner types into the search box anyway.
 */
export function ScanButton({ onCode, label }: { onCode: (code: string) => void; label?: string }) {
  const t = useT();
  const [supported, setSupported] = useState(false);
  const [open, setOpen] = useState(false);
  useEffect(() => { setSupported(!!detectorCtor() && !!navigator.mediaDevices?.getUserMedia); }, []);
  if (!supported) return null;
  return (
    <>
      <button type="button" className="btn-secondary" onClick={() => setOpen(true)} data-testid="scan-open">
        <ScanBarcode className="size-4" aria-hidden />{label ?? t('sc.scan.button')}
      </button>
      {open && <ScanDialog onClose={() => setOpen(false)} onCode={(c) => { setOpen(false); onCode(c); }} />}
    </>
  );
}

function ScanDialog({ onClose, onCode }: { onClose: () => void; onCode: (code: string) => void }) {
  const t = useT();
  const video = useRef<HTMLVideoElement>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let stream: MediaStream | null = null;
    let stop = false;
    let frame = 0;
    const Ctor = detectorCtor();
    (async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false });
        if (stop || !video.current) return;
        video.current.srcObject = stream;
        await video.current.play();
        const detector = new Ctor!({ formats: FORMATS });
        const tick = async () => {
          if (stop || !video.current) return;
          try {
            const found = await detector.detect(video.current);
            const code = found.find((f) => f.rawValue)?.rawValue;
            if (code) { navigator.vibrate?.(60); onCode(code.trim()); return; }
          } catch { /* a frame that could not be read */ }
          frame = window.setTimeout(() => void tick(), 180);
        };
        void tick();
      } catch {
        setError(t('sc.scan.noCamera'));
      }
    })();
    return () => { stop = true; window.clearTimeout(frame); stream?.getTracks().forEach((tr) => tr.stop()); };
  }, [onCode, t]);

  useEffect(() => {
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4" role="dialog" aria-modal="true" aria-label={t('sc.scan.title')} data-testid="scan-dialog">
      <div className="w-full max-w-md overflow-hidden rounded-2xl bg-white">
        <div className="flex items-center justify-between px-4 py-3">
          <p className="font-semibold">{t('sc.scan.title')}</p>
          <button type="button" onClick={onClose} className="flex size-9 items-center justify-center rounded-full hover:bg-ink-100" aria-label={t('common.close')}><X className="size-5" aria-hidden /></button>
        </div>
        {error ? <p className="px-4 pb-6 text-sm text-danger-600" role="alert">{error}</p> : (
          <div className="relative aspect-[4/3] bg-black">
            <video ref={video} className="size-full object-cover" playsInline muted />
            <div className="pointer-events-none absolute inset-x-8 top-1/2 h-24 -translate-y-1/2 rounded-xl border-2 border-white/90 shadow-[0_0_0_9999px_rgb(0_0_0/0.35)]" aria-hidden />
          </div>
        )}
        <p className="px-4 py-3 text-center text-sm text-ink-500">{t('sc.scan.hint')}</p>
      </div>
    </div>
  );
}
