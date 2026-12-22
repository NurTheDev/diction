import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {PRIMARY_SITE_ORIGIN,publicAlternates,siteOrigin} from '../src/lib/seo/site-url';
import robots from '../src/app/robots';

const domain='https://www.dictioncoachingcenter.com';
assert.equal(PRIMARY_SITE_ORIGIN,domain);
assert.equal(siteOrigin({NODE_ENV:'production',NEXTAUTH_URL:'https://diction-coaching.vercel.app'}),domain,
  'the auth host cannot leak into the public sitemap or social image URLs');
assert.equal(siteOrigin({NODE_ENV:'production',SITE_URL:'https://www.dictioncoachingcenter.com/'}),domain);
assert.equal(siteOrigin({NODE_ENV:'development',NEXTAUTH_URL:'http://localhost:3000'}),'http://localhost:3000');
assert.equal(siteOrigin({NODE_ENV:'production',SITE_URL:'https://host.test/private',NEXTAUTH_URL:'https://diction-coaching.vercel.app'}),domain,
  'a site origin with a path is refused');
assert.equal(siteOrigin({NODE_ENV:'production',SITE_URL:'http://example.test'}),domain,
  'production public URLs must use HTTPS');
const bn=publicAlternates('bn','blog/hello',domain),en=publicAlternates('en','blog/hello',domain);
assert.equal(bn?.canonical,`${domain}/bn/blog/hello`);
assert.equal(en?.canonical,`${domain}/en/blog/hello`);
assert.deepEqual(bn?.languages,en?.languages,'language alternates are reciprocal');
assert.equal(bn?.languages?.['x-default'],`${domain}/bn/blog/hello`);
const old=process.env.VERCEL_ENV,oldNode=process.env.NODE_ENV,oldSite=process.env.SITE_URL;
try{
  delete process.env.VERCEL_ENV;
  delete process.env.SITE_URL;
  Object.assign(process.env,{NODE_ENV:'production'});
  const live=robots();
  assert.equal(live.sitemap,`${domain}/sitemap.xml`);
  assert.equal(Array.isArray(live.rules),false,'one robots rule');
  const rule=live.rules as {disallow:string[]};
  assert.ok(rule.disallow.includes('/bn/parent')&&rule.disallow.includes('/en/dashboard'));
  const blocked=(path:string)=>rule.disallow.some(pattern=>pattern.endsWith('$')
    ?path===pattern.slice(0,-1):path.startsWith(pattern));
  for(const locale of ['bn','en']){
    assert.ok(blocked(`/${locale}/teacher`),'the teacher portal root is excluded');
    assert.ok(blocked(`/${locale}/teacher/attendance`),'teacher portal children are excluded');
    assert.ok(!blocked(`/${locale}/teachers`),'the public teacher directory must stay discoverable');
  }
  const sitemapSource=readFileSync('src/app/sitemap.ts','utf8');
  const staticPages=/const pages=\[([\s\S]*?)\];/.exec(sitemapSource);
  assert.ok(staticPages,'sitemap public page list is readable by this test');
  const staticPaths=[...staticPages![1].matchAll(/'([^']*)'/g)].map(match=>match[1]);
  const dynamicPaths=[...sitemapSource.matchAll(/path:`([^`]+)`/g)]
    .map(match=>match[1].replace(/\$\{[^}]+\}/g,'sample'));
  assert.ok(staticPaths.includes('teachers')&&dynamicPaths.some(path=>path.startsWith('blog/')));
  for(const locale of ['bn','en'])for(const path of [...staticPaths,...dynamicPaths]){
    const url=`/${locale}${path?`/${path}`:''}`;
    assert.ok(!blocked(url),`public sitemap path ${url} must not be excluded by robots`);
  }
  process.env.VERCEL_ENV='preview';
  assert.equal((robots().rules as {disallow:string}).disallow,'/','staging is not indexed');
}finally{
  if(old===undefined)delete process.env.VERCEL_ENV;else process.env.VERCEL_ENV=old;
  if(oldNode===undefined)Reflect.deleteProperty(process.env,'NODE_ENV');else Object.assign(process.env,{NODE_ENV:oldNode});
  if(oldSite===undefined)delete process.env.SITE_URL;else process.env.SITE_URL=oldSite;
}
console.log('SEO: one HTTPS domain, reciprocal hreflang, private-route exclusion and preview isolation.');
