import assert from 'node:assert/strict';
import {homeJsonLd,jsonLdText} from '../src/components/public/json-ld';

// 1. Text typed into the admin can never close the script tag.
const text=jsonLdText({name:'</script><script>alert(1)</script>'});
assert.ok(!text.includes('<'),'every < is escaped');
assert.equal(JSON.parse(text).name,'</script><script>alert(1)</script>','and the value still reads back unchanged');

// 2. The homepage graph: organization always, empty fields left out, FAQ answers as plain text.
const site={name:'Diction',website:'https://example.test/',phone:'',address:'Mirpur',logoUrl:'/brand/logo.png',facebook:'https://fb.example/diction',youtube:''};
const data=homeJsonLd({site,faqs:[{question:'<b>Fee?</b>',answer:'<p>Monthly  fee</p>'},{question:'',answer:'x'}],origin:'https://ignored.test',locale:'bn'});
const graph=data['@graph'] as Record<string,any>[];
const org=graph.find(x=>x['@type']==='EducationalOrganization')!;
assert.equal(org.url,'https://example.test/bn','the site setting wins over the request origin, trailing slash removed');
assert.equal(org.logo,'https://example.test/brand/logo.png','a relative logo becomes absolute');
assert.equal(org.telephone,undefined,'an empty phone is left out, not sent blank');
assert.deepEqual(org.sameAs,['https://fb.example/diction'],'only filled social links');
assert.equal(org.address.streetAddress,'Mirpur');
const faq=graph.find(x=>x['@type']==='FAQPage')!;
assert.equal(faq.mainEntity.length,1,'a question with no text is skipped');
assert.equal(faq.mainEntity[0].name,'Fee?');
assert.equal(faq.mainEntity[0].acceptedAnswer.text,'Monthly fee','markup and doubled spaces are stripped');
assert.equal(homeJsonLd({site,faqs:[],origin:'',locale:'en'})['@graph'] instanceof Array&&(homeJsonLd({site,faqs:[],origin:'',locale:'en'})['@graph'] as unknown[]).length,1,'no FAQ, no FAQPage');
console.log('JSON-LD: escaped against script injection; organization with only filled fields and an absolute logo; FAQ as plain text, empty ones skipped.');
