/**
 * Seller Central has its own address (SELLER_HOST, e.g. sell.fastmovex.qa), like Amazon Seller Central: the shop never
 * links to it and answers its pages with "not found", and the seller address shows only Seller Central.
 * Without SELLER_HOST (local development, tests) both live on one address, as before.
 */
export function sellerHost(env: Record<string, string | undefined> = process.env): string | null {
  const h = (env.SELLER_HOST ?? '').trim().toLowerCase().replace(/^https?:\/\//, '').replace(/\/.*$/, '');
  return h || null;
}

export function isSellerSite(host: string | null | undefined, env: Record<string, string | undefined> = process.env): boolean {
  const s = sellerHost(env);
  return !!s && !!host && host.trim().toLowerCase() === s;
}

/** Seller Central pages (and the seller rules) */
export const SELLER_PATH = /^\/(en|ar)\/(seller|seller-policy)(\/|$)/;
/** What the seller address may open: Seller Central, and the shared pages behind its links (password reset, terms, privacy). */
export const SELLER_SITE_PATH = /^\/(en|ar)\/(seller|seller-policy|forgot-password|reset-password|verify-email|terms|privacy)(\/|$)/;

/** Where the seller address sends a path it does not serve (null = serve it). */
export function sellerSiteRedirect(pathname: string, search: string): string | null {
  const m = pathname.match(/^\/(en|ar)(\/.*)?$/);
  if (!m) return null;
  const l = m[1];
  const rest = m[2] ?? '';
  if (rest === '/login' || rest.startsWith('/login/')) return `/${l}/seller/login${search}`;
  if (rest === '/register' || rest.startsWith('/register/')) return `/${l}/seller/register${search}`;
  if (SELLER_SITE_PATH.test(pathname)) return null;
  return `/${l}/seller`;
}
