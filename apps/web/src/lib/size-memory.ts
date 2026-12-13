/**
 * "Your size": the sizes a shopper picked in a department (Men's shoes: 42) are kept in a cookie and used again the next
 * time, on the server, so the first paint already shows their size. One entry per department (the first two levels of
 * the category path), at most 20. Pure helpers, shared by the page (reads) and the browser (writes).
 */
export const SIZE_COOKIE = 'fmx_sizes';
const MAX_SCOPES = 20;

export type SizeMap = Record<string, string[]>;

/** Department of a category page: "shoes/men-shoes" for Men's sneakers, "shoes" for Shoes. */
export function sizeScope(crumbs: { slug: string }[]): string {
  return crumbs.slice(0, 2).map((c) => c.slug).join('/');
}

export function readSizes(raw: string | undefined): SizeMap {
  if (!raw) return {};
  try {
    const v = JSON.parse(decodeURIComponent(raw)) as unknown;
    if (!v || typeof v !== 'object' || Array.isArray(v)) return {};
    const out: SizeMap = {};
    for (const [k, list] of Object.entries(v as Record<string, unknown>)) {
      if (!/^[a-z0-9-]+(\/[a-z0-9-]+)?$/.test(k) || !Array.isArray(list)) continue;
      const sizes = list.filter((x): x is string => typeof x === 'string' && x.length > 0 && x.length <= 30).slice(0, 10);
      if (sizes.length) out[k] = sizes;
    }
    return out;
  } catch {
    return {};
  }
}

/** The map with this department set (or removed when sizes is empty); the newest department last, oldest dropped. */
export function withSizes(map: SizeMap, scope: string, sizes: string[]): SizeMap {
  const { [scope]: _old, ...rest } = map;
  const next: SizeMap = sizes.length ? { ...rest, [scope]: sizes.slice(0, 10) } : rest;
  const keys = Object.keys(next);
  return keys.length > MAX_SCOPES ? Object.fromEntries(keys.slice(-MAX_SCOPES).map((k) => [k, next[k]])) : next;
}

export const writeSizes = (map: SizeMap) => encodeURIComponent(JSON.stringify(map));
