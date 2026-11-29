'use client';

import { X } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { GalleryImage } from './Gallery';

const MAX = 4;

/**
 * Full-screen photos: swipe between them, pinch (or double-tap) to zoom, drag to look around a zoomed photo.
 * Plain <img> so the full-size file is shown, not the small card copy.
 */
export function ZoomViewer({ images, start, onClose, closeLabel, hint }: { images: GalleryImage[]; start: number; onClose: (index: number) => void; closeLabel: string; hint: string }) {
  const [index, setIndex] = useState(start);
  const [scale, setScale] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const track = useRef<HTMLDivElement>(null);
  const box = useRef<HTMLDivElement>(null);
  const touch = useRef<{ d0: number; s0: number; x0: number; y0: number; px: number; py: number; tap: number } | null>(null);
  const lastTap = useRef(0);

  const reset = useCallback(() => { setScale(1); setPan({ x: 0, y: 0 }); }, []);
  const close = useCallback(() => onClose(index), [index, onClose]);

  useEffect(() => {
    const el = track.current;
    if (el) el.scrollTo({ left: el.clientWidth * start * (getComputedStyle(el).direction === 'rtl' ? -1 : 1), behavior: 'auto' });
    const prev = document.activeElement as HTMLElement | null;
    box.current?.focus();
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(index); };
    window.addEventListener('keydown', onKey);
    document.documentElement.style.overflow = 'hidden';
    return () => { window.removeEventListener('keydown', onKey); document.documentElement.style.overflow = ''; prev?.focus?.(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const onScroll = () => {
    const el = track.current;
    if (!el || scale > 1) return;
    const i = Math.round(Math.abs(el.scrollLeft) / el.clientWidth);
    if (i !== index) { setIndex(i); reset(); }
  };

  /** keep a zoomed photo inside the screen */
  const clamp = (x: number, y: number, s: number) => {
    const w = (box.current?.clientWidth ?? 0) * (s - 1) / 2;
    const h = (box.current?.clientHeight ?? 0) * (s - 1) / 2;
    return { x: Math.max(-w, Math.min(w, x)), y: Math.max(-h, Math.min(h, y)) };
  };
  const dist = (t: React.TouchList) => Math.hypot(t[0].clientX - t[1].clientX, t[0].clientY - t[1].clientY);

  const onTouchStart = (e: React.TouchEvent) => {
    if (e.touches.length === 2) touch.current = { d0: dist(e.touches), s0: scale, x0: 0, y0: 0, px: pan.x, py: pan.y, tap: 0 };
    else if (e.touches.length === 1) touch.current = { d0: 0, s0: scale, x0: e.touches[0].clientX, y0: e.touches[0].clientY, px: pan.x, py: pan.y, tap: Date.now() };
  };
  const onTouchMove = (e: React.TouchEvent) => {
    const t = touch.current;
    if (!t) return;
    if (e.touches.length === 2 && t.d0) {
      const s = Math.max(1, Math.min(MAX, t.s0 * (dist(e.touches) / t.d0)));
      setScale(s);
      setPan((p) => clamp(p.x, p.y, s));
    } else if (e.touches.length === 1 && scale > 1) {
      setPan(clamp(t.px + e.touches[0].clientX - t.x0, t.py + e.touches[0].clientY - t.y0, scale));
    }
  };
  const onTouchEnd = (e: React.TouchEvent) => {
    const t = touch.current;
    if (e.touches.length === 0) touch.current = null;
    if (scale < 1.05) reset();
    if (!t || t.d0 || Date.now() - t.tap > 250) return;
    const now = Date.now();
    if (now - lastTap.current < 300) { toggle(e.changedTouches[0].clientX, e.changedTouches[0].clientY); lastTap.current = 0; }
    else lastTap.current = now;
  };
  /** double-tap / double-click: zoom in where tapped, or back out */
  const toggle = (cx: number, cy: number) => {
    if (scale > 1) { reset(); return; }
    const r = box.current!.getBoundingClientRect();
    const s = 2.5;
    setScale(s);
    setPan(clamp((r.left + r.width / 2 - cx) * (s - 1), (r.top + r.height / 2 - cy) * (s - 1), s));
  };

  return (
    <div
      ref={box}
      role="dialog"
      aria-modal="true"
      aria-label={hint}
      tabIndex={-1}
      className="fixed inset-0 z-[60] flex flex-col bg-white outline-none"
      data-testid="zoom-viewer"
    >
      <div className="flex items-center justify-between px-4 pb-2 pt-[calc(0.75rem+env(safe-area-inset-top))]">
        <span className="tabular rounded-full bg-ink-100 px-3 py-1 text-sm font-semibold text-ink-800" dir="ltr" data-testid="zoom-count">{index + 1} / {images.length}</span>
        <button type="button" onClick={close} aria-label={closeLabel} className="flex size-11 items-center justify-center rounded-full bg-ink-100 text-ink-900" data-testid="zoom-close">
          <X className="size-6" aria-hidden />
        </button>
      </div>
      <div
        ref={track}
        onScroll={onScroll}
        className={`no-scrollbar flex min-h-0 flex-1 snap-x snap-mandatory ${scale > 1 ? 'overflow-hidden' : 'overflow-x-auto'}`}
      >
        {images.map((im, i) => (
          <div
            key={im.id}
            className="relative flex h-full w-full shrink-0 snap-center items-center justify-center overflow-hidden"
            style={{ touchAction: scale > 1 || i !== index ? 'none' : 'pan-x' }}
            onTouchStart={i === index ? onTouchStart : undefined}
            onTouchMove={i === index ? onTouchMove : undefined}
            onTouchEnd={i === index ? onTouchEnd : undefined}
            onDoubleClick={i === index ? (e) => toggle(e.clientX, e.clientY) : undefined}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={im.url}
              alt={im.alt}
              draggable={false}
              className="max-h-full max-w-full select-none object-contain"
              style={i === index ? { transform: `translate(${pan.x}px, ${pan.y}px) scale(${scale})`, transition: touch.current ? 'none' : 'transform 180ms ease-out' } : undefined}
              data-testid={i === index ? 'zoom-image' : undefined}
            />
          </div>
        ))}
      </div>
      {images.length > 1 && (
        <div className="flex justify-center gap-1.5 pt-2">
          {images.map((im, i) => (
            <span key={im.id} className={`h-1.5 rounded-full ${i === index ? 'w-5 bg-brand-600' : 'w-1.5 bg-ink-300'}`} />
          ))}
        </div>
      )}
      <p className="px-4 pb-[calc(0.75rem+env(safe-area-inset-bottom))] pt-2 text-center text-xs text-ink-500">{hint}</p>
    </div>
  );
}
