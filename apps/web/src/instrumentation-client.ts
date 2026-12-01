/**
 * Browser error reporting (Sentry). Off unless NEXT_PUBLIC_SENTRY_DSN is set at build time.
 * Events go to our own /api/monitor (tunnel), so the strict CSP and ad blockers don't drop them.
 * No session replay, no IPs, no form contents.
 */
type SentryModule = typeof import('@sentry/nextjs');
let Sentry: SentryModule | null = null;

const dsn = process.env.NEXT_PUBLIC_SENTRY_DSN?.trim();
// The SDK is large: it loads once the page is idle instead of sitting in the first bundle every visitor downloads and runs.
function start() {
  void import('@sentry/nextjs').then((mod) => {
    Sentry = mod;
    mod.init({
    dsn,
    environment: process.env.NEXT_PUBLIC_SENTRY_ENVIRONMENT || process.env.NODE_ENV,
    sendDefaultPii: false,
    tracesSampleRate: 0.05,
    // extensions and old in-app browsers make noise that is not ours
    ignoreErrors: ['ResizeObserver loop', 'Non-Error promise rejection captured', /^Script error\.?$/],
    denyUrls: [/^chrome-extension:\/\//, /^moz-extension:\/\//, /^safari-(web-)?extension:\/\//],
    beforeSend(event) {
      if (event.request) { delete event.request.cookies; delete event.request.data; }
      if (event.user) event.user = event.user.id ? { id: event.user.id } : undefined;
      return event;
    },
    });
  });
}

if (dsn && typeof window !== 'undefined') {
  const idle = (window as unknown as { requestIdleCallback?: (cb: () => void, o?: { timeout: number }) => void }).requestIdleCallback;
  const go = () => (idle ? idle(start, { timeout: 3000 }) : window.setTimeout(start, 1500));
  if (document.readyState === 'complete') go(); else window.addEventListener('load', go, { once: true });
}

export const onRouterTransitionStart = (...args: Parameters<SentryModule['captureRouterTransitionStart']>) => Sentry?.captureRouterTransitionStart(...args);
