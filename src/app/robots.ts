import type {MetadataRoute} from 'next';
import {siteOrigin} from '@/lib/seo/site-url';

const privatePaths=['admin','parent','dashboard','portal','account','login','forgot-password',
  'reset-password','admission/track','trial-feedback','portal-preview','admin-preview'];

export default function robots():MetadataRoute.Robots{
  // Vercel previews are not copies of the public site to be indexed.
  if(process.env.VERCEL_ENV==='preview')return {rules:{userAgent:'*',disallow:'/'}};
  return {
    rules:{userAgent:'*',allow:'/',disallow:[
      '/api/',...['bn','en'].flatMap(locale=>[
        ...privatePaths.map(path=>`/${locale}/${path}`),
        `/${locale}/teacher$`, `/${locale}/teacher/`,
      ]),
    ]},
    sitemap:`${siteOrigin()}/sitemap.xml`,
  };
}
