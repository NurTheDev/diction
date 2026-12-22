# Search visibility for dictioncoachingcenter.com

The public canonical host is **https://www.dictioncoachingcenter.com**. The apex domain already redirects to `www`. Keep one host; do not submit both hosts as separate sitemaps. The app uses this host for canonical URLs, translated alternates, the sitemap, the default social image and structured-data URLs, even if the authentication callback host still points to a Vercel URL.

## Deployment checks (owner)

1. In the **Production** deployment environment, set `SITE_URL=https://www.dictioncoachingcenter.com` (optional while using the current default, recommended for explicitness). Keep `NEXTAUTH_URL` and `AUTH_URL` equal to the **real sign-in origin**; if sign-in runs on the new domain, change both to `https://www.dictioncoachingcenter.com` together. Do not put a path or trailing slash in these values. Redeploy after changes.
2. In your domain provider/Vercel, make the apex and any old public host redirect **permanently** to `www` while preserving paths and query strings. Canonical tags help consolidate duplicates, but a redirect is stronger. Do not redirect preview deployment hosts to production.
3. Visit `https://www.dictioncoachingcenter.com/robots.txt` and `/sitemap.xml`. The robots file must advertise the `www` sitemap, whose `<loc>` URLs must all use `www`, not `diction-coaching.vercel.app`. Check `/bn`, `/en`, one course, one blog post and one published sheet for a self-referencing canonical and reciprocal Bengali/English `hreflang` links. Private portals should be excluded and have `noindex` metadata.
4. Verify both the `www` domain and the apex in **Google Search Console** (ideally verify the domain property with DNS), submit **only** `https://www.dictioncoachingcenter.com/sitemap.xml`, then use URL Inspection on the two homepages and a published article. This requires ownership verification in Google; code cannot do it for you. Indexing and ranking are never guaranteed or immediate.
5. Keep the Google Business Profile's real name, Mirpur address, phone, hours and website consistent with the site's visible contact page; correct inaccuracies instead of adding made-up review scores or keyword-stuffed names. Publish original, useful class-specific information and updates with descriptive titles/images and proper consent. Structured-data markup must reflect information visible to visitors.

## Change control

The sitemap lists public static routes plus currently published blog posts, practice tests, courses, lecture sheets and consented achievements. New entries appear when content is published; private marks, fees and account routes do not enter it. Preview deployments advertise `Disallow: /`. The canonical origin is set in `src/lib/seo/site-url.ts`. If the primary public domain changes, update its default and the Production `SITE_URL` together, and redirect the previous domain.
