import * as Sentry from '@sentry/nextjs';

/** Fail early on a normal server start. Explicit preview mode never enables integrations. */
export async function register(){
  if(process.env.NEXT_RUNTIME==='nodejs'){
    if(process.env.PREVIEW_WITHOUT_SERVICES==='1' && process.env.NODE_ENV!=='production'){
      console.warn('Preview mode: external services and authentication require .env.local.');
      return;
    }
    const {serverEnv}=await import('./lib/env');
    serverEnv();
    // Server error monitoring: off until SENTRY_DSN (or NEXT_PUBLIC_SENTRY_DSN) is set; errors only, no personal data.
    Sentry.init({
      dsn:process.env.SENTRY_DSN||process.env.NEXT_PUBLIC_SENTRY_DSN,
      enabled:!!(process.env.SENTRY_DSN||process.env.NEXT_PUBLIC_SENTRY_DSN)&&process.env.NODE_ENV==='production'&&process.env.CENTER_DATA_MODE!=='test',
      dataCollection:{userInfo:false,cookies:false,httpHeaders:false,httpBodies:[],urlQueryParams:false},
      tracesSampleRate:0,
    });
  }
}

/** Every server render, route handler and action error goes to Sentry with the route it came from. */
export const onRequestError=Sentry.captureRequestError;
