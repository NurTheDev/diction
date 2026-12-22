/** #27 · class landing pages: the URL grammar, JSON-LD, metadata and the sitemap entry. */
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {classPageJsonLd,gradeFromParam,gradeParam} from '../src/lib/content/class-pages';

assert.equal(gradeFromParam('class-8'),'8');
assert.equal(gradeFromParam('class-12'),'12');
assert.equal(gradeFromParam('class-1'),'1','the owner asked for classes 1–12');
for(const bad of ['class-0','class-13','8','class-08x','Class-8','class-'])assert.equal(gradeFromParam(bad),null,bad);
assert.equal(gradeParam('9'),'class-9');

const ld=classPageJsonLd({origin:'https://example.test/',locale:'en',grade:'8',name:'Class 8',courses:[{title:'Maths',description:'d'},{title:'English',description:'e'}]});
assert.equal(ld.url,'https://example.test/en/courses/class-8');
assert.equal(ld['@type'],'ItemList');
assert.deepEqual(ld.itemListElement.map(i=>[i.position,i.item['@type'],i.item.name]),[[1,'Course','Maths'],[2,'Course','English']]);

const page=readFileSync('src/app/[locale]/courses/[grade]/page.tsx','utf8');
assert.ok(page.includes('generateMetadata')&&page.includes('publicAlternates(')&&page.includes('<JsonLd'),
  'metadata uses the shared canonical/alternate URL helper and renders JSON-LD');
assert.ok(page.includes('data.status === "ready" && !courses.length) notFound()'),
  'a loaded class with no published courses has no page; a failed catalog read does not fake a 404');
assert.ok(page.includes('href="/trial-class"'),'links to the trial booking');
const sitemap=readFileSync('src/app/sitemap.ts','utf8');
assert.ok(sitemap.includes('publishedCourseGrades()')&&sitemap.includes('courses/${gradeParam(grade)}')
  &&sitemap.includes('...value(grades).map('),'each published class grade produces sitemap paths in both locales');
assert.ok(readFileSync('src/actions/course.ts','utf8').includes("revalidatePath('/[locale]/courses/[grade]','page')"),'course edits refresh the pages');
console.log('Class pages: class-1…class-12 only, Course JSON-LD, canonical metadata, trial link, sitemap entries for published grades.');
