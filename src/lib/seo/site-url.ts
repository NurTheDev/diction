import type {Metadata} from 'next';

/** One public origin for metadata, structured data and the sitemap. Auth's callback URL is
 * intentionally separate: it may still be the old Vercel host after the custom domain is attached. */
export const PRIMARY_SITE_ORIGIN='https://www.dictioncoachingcenter.com';

export function siteOrigin(env:NodeJS.ProcessEnv=process.env):string{
  const fallback=env.NODE_ENV==='production'&&env.CENTER_DATA_MODE!=='test'
    ?PRIMARY_SITE_ORIGIN:env.NEXTAUTH_URL||'http://localhost:3000';
  const candidate=env.SITE_URL||fallback;
  try{
    const url=new URL(candidate);
    if(!['https:','http:'].includes(url.protocol)||url.username||url.password||url.pathname!=='/'||url.search||url.hash||
      (env.NODE_ENV==='production'&&env.CENTER_DATA_MODE!=='test'&&url.protocol!=='https:'))throw Error('Invalid site origin');
    return url.origin;
  }catch{return PRIMARY_SITE_ORIGIN}
}

/** Canonical and reciprocal translated URLs; x-default sends language-neutral visitors to Bangla. */
export function publicAlternates(locale:string,path='',origin=siteOrigin()):Metadata['alternates']{
  const suffix=path?`/${path.replace(/^\/+|\/+$/g,'')}`:'';
  return {canonical:`${origin}/${locale}${suffix}`,languages:{
    'bn-BD':`${origin}/bn${suffix}`,
    'en':`${origin}/en${suffix}`,
    'x-default':`${origin}/bn${suffix}`,
  }};
}
