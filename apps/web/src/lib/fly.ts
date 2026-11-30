'use client';

/**
 * FMX "added" motion: the product photo flies into the cart icon in an arc and the icon gives a small bump, like the
 * big shopping apps, but short (under 0.7 s) so it never slows anyone down. Shoppers who ask their phone for less
 * motion only get the bump-free result: the badge number changes, nothing moves.
 */
function reduced(): boolean {
  try { return window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch { return false; }
}

/** The cart icon the shopper can see right now (header on computers, bottom tab bar on phones). */
function visibleCartIcon(): HTMLElement | null {
  const all = [...document.querySelectorAll<HTMLElement>('[data-cart-icon]')];
  return all.find((el) => {
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0 && r.top >= 0 && r.bottom <= window.innerHeight && getComputedStyle(el).visibility !== 'hidden';
  }) ?? null;
}

/** The cart icon(s) jump once. */
export function bumpCart(): void {
  if (reduced()) return;
  for (const el of document.querySelectorAll<HTMLElement>('[data-cart-icon]')) {
    el.classList.remove('fmx-bump');
    void el.offsetWidth; // restart the animation
    el.classList.add('fmx-bump');
  }
}

/** Flies a copy of `img` to the visible cart icon, then bumps it. Without a photo or a visible icon: just the bump. */
export function flyToCart(img: HTMLImageElement | null | undefined): void {
  if (reduced()) return;
  const target = visibleCartIcon();
  const from = img?.getBoundingClientRect();
  if (!img || !target || !from || from.width === 0 || typeof img.animate !== 'function') { bumpCart(); return; }
  const to = target.getBoundingClientRect();
  const size = Math.min(from.width, from.height, 120);
  const x0 = from.left + from.width / 2 - size / 2;
  const y0 = from.top + from.height / 2 - size / 2;
  const dx = to.left + to.width / 2 - (x0 + size / 2);
  const dy = to.top + to.height / 2 - (y0 + size / 2);
  const ghost = document.createElement('img');
  ghost.src = img.currentSrc || img.src;
  ghost.alt = '';
  ghost.setAttribute('aria-hidden', 'true');
  Object.assign(ghost.style, {
    position: 'fixed', left: `${x0}px`, top: `${y0}px`, width: `${size}px`, height: `${size}px`, objectFit: 'contain',
    zIndex: '80', pointerEvents: 'none', borderRadius: '16px', background: 'white', boxShadow: '0 10px 30px rgb(80 20 160 / .28)',
  });
  document.body.appendChild(ghost);
  // up a little first, then down into the icon (an arc), shrinking as it goes
  const lift = Math.min(-60, dy * 0.25 - 60);
  const anim = ghost.animate([
    { transform: 'translate(0, 0) scale(1)', opacity: 1 },
    { transform: `translate(${dx * 0.45}px, ${lift}px) scale(.62)`, opacity: 1, offset: 0.45 },
    { transform: `translate(${dx}px, ${dy}px) scale(.14)`, opacity: 0.35 },
  ], { duration: 640, easing: 'cubic-bezier(.45, .05, .35, 1)' });
  const done = () => { ghost.remove(); bumpCart(); };
  anim.onfinish = done;
  anim.oncancel = done;
}

/** The product photo next to an element inside a product card (the card's "Add" button). */
export function cardImage(el: Element | null): HTMLImageElement | null {
  return el?.closest('article')?.querySelector('img') ?? null;
}
