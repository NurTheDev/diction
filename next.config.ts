import type {NextConfig} from 'next';
import {withSentryConfig} from '@sentry/nextjs/config';
import createNextIntlPlugin from 'next-intl/plugin';
const withNextIntl = createNextIntlPlugin('./src/i18n/request.ts');
const prod=process.env.NODE_ENV==='production'&&process.env.CENTER_DATA_MODE!=='test';
/* Content-Security-Policy: only this site's own scripts run, and the owner's Facebook ads pixel (public pages only, src/lib/meta-pixel.ts). 'unsafe-inline' stays because Next.js writes
   inline bootstrap scripts (removing it needs a per-request nonce, which would make every page dynamic);
   'wasm-unsafe-eval' is for the PDF viewer. Frames: YouTube and Google Maps. Connect: Sentry's intake. */
const csp=[
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval' https://connect.facebook.net${prod?'':" 'unsafe-eval'"}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob: https:",
  "font-src 'self' data:",
  "media-src 'self' blob: https:",
  `connect-src 'self' https://*.sentry.io https://www.facebook.com https://connect.facebook.net${prod?'':' ws: wss:'}`,
  "frame-src 'self' https://www.youtube.com https://www.youtube-nocookie.com https://maps.google.com https://www.google.com",
  "worker-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  ...(prod?["frame-ancestors 'self'","upgrade-insecure-requests"]:[]),
].join('; ');
// Test apps share one build but not one database, so a page cached by one must not be written where the next reads it.
const config: NextConfig = {...(process.env.DICTION_TEST_BUILD==='1'&&process.env.CENTER_DATA_MODE==='test'?{typescript:{ignoreBuildErrors:true}}:{}),devIndicators:false,experimental:{...(process.env.DICTION_TEST_BUILD==='1'?{cpus:1,webpackMemoryOptimizations:true,webpackBuildWorker:false}:{}),...(process.env.CENTER_DATA_MODE==='test'?{isrFlushToDisk:false}:{}),serverActions:{bodySizeLimit:"3mb"}},allowedDevOrigins:['*.e2b.app','127.0.0.1','localhost'],...(process.env.INTEGRATION_TEST_ROOT?{turbopack:{root:process.env.INTEGRATION_TEST_ROOT}}:{}),images:{remotePatterns:[{protocol:'https',hostname:'res.cloudinary.com'}]}, poweredByHeader:false,async headers(){return [{source:'/:path*',headers:[{key:'X-Content-Type-Options',value:'nosniff'},{key:'Referrer-Policy',value:'strict-origin-when-cross-origin'},{key:'Permissions-Policy',value:'camera=(self), microphone=(self), geolocation=(self)'},{key:'Content-Security-Policy',value:csp},...(prod?[{key:'X-Frame-Options',value:'SAMEORIGIN'}]:[])]}]}};
export default withSentryConfig(withNextIntl(config),{
  org:'diction-5g',
  project:'diction-coaching',
  authToken:process.env.SENTRY_AUTH_TOKEN,
  silent:!process.env.CI,
});
