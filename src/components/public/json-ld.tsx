/**
 * Structured data for search engines (schema.org JSON-LD). `<` is escaped so text typed into the admin
 * (an FAQ answer, a post title) can never close the script tag and run as markup.
 */
export function JsonLd({data}:{data:Record<string,unknown>}){
  return <script type="application/ld+json" dangerouslySetInnerHTML={{__html:jsonLdText(data)}}/>;
}

export function jsonLdText(data:Record<string,unknown>):string{
  return JSON.stringify(data).replace(/</g,'\\u003c');
}

const plain=(html:string)=>html.replace(/<[^>]*>/g,' ').replace(/\s+/g,' ').trim();
const clean=(values:(string|undefined|null)[])=>values.map(v=>(v||'').trim()).filter(Boolean);

/** The centre itself plus its FAQ, for the homepage. Empty values are left out rather than sent blank. */
export function homeJsonLd({site,faqs,origin,locale}:{
  site:{name:string;website:string;phone:string;address:string;logoUrl:string;facebook:string;youtube:string};
  faqs:{question:string;answer:string}[];origin:string;locale:string;
}):Record<string,unknown>{
  const url=(site.website||origin).replace(/\/$/,'');
  const org:Record<string,unknown>={
    '@type':'EducationalOrganization','@id':`${url}/#organization`,name:site.name,url:`${url}/${locale}`,
    foundingDate:'2011',inLanguage:['bn','en'],
  };
  if(site.logoUrl)org.logo=site.logoUrl.startsWith('http')?site.logoUrl:`${url}${site.logoUrl}`;
  if(site.phone)org.telephone=site.phone;
  if(site.address)org.address={'@type':'PostalAddress',streetAddress:site.address,addressCountry:'BD'};
  const sameAs=clean([site.facebook,site.youtube]);
  if(sameAs.length)org.sameAs=sameAs;
  const graph:Record<string,unknown>[]=[org];
  const faq=faqs.filter(x=>x.question&&x.answer).slice(0,30);
  if(faq.length)graph.push({'@type':'FAQPage',mainEntity:faq.map(x=>({
    '@type':'Question',name:plain(x.question),acceptedAnswer:{'@type':'Answer',text:plain(x.answer)},
  }))});
  return {'@context':'https://schema.org','@graph':graph};
}
