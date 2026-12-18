import * as Sentry from '@sentry/nextjs';

/* Error monitoring in the browser. Off until NEXT_PUBLIC_SENTRY_DSN is set; errors only (no tracing,
   no replays) and no personal data, so the free Sentry plan is enough. */
Sentry.init({
  dsn: process.env.NEXT_PUBLIC_SENTRY_DSN,
  enabled: !!process.env.NEXT_PUBLIC_SENTRY_DSN && process.env.NODE_ENV === 'production',
  dataCollection: {userInfo: false, cookies: false, httpHeaders: false, httpBodies: [], urlQueryParams: false},
  tracesSampleRate: 0,
});

export const onRouterTransitionStart = Sentry.captureRouterTransitionStart;
