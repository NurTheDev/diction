import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {noticeReach} from '../src/lib/portal/notice-reach';

// Roadmap #20: "seen by N of M" counts only the notice's own audience, each person once.
const audience=new Map([['b1',new Set(['s1','p1','s2'])],['b2',new Set(['s3'])]]);
const reach=noticeReach([{id:'n1',batch:'b1'},{id:'n2',batch:'b2'},{id:'n3',batch:'b9'}],audience,[
  {notice:'n1',user:'s1'},{notice:'n1',user:'s1'},{notice:'n1',user:'p1'},{notice:'n1',user:'teacher'},{notice:'n2',user:'s1'}]);
assert.deepEqual(reach.get('n1'),{seen:2,audience:3},'a repeat read and an outsider do not count');
assert.deepEqual(reach.get('n2'),{seen:0,audience:1},'a read by someone outside that batch does not count');
assert.deepEqual(reach.get('n3'),{seen:0,audience:0},'a batch with nobody linked');
const library=readFileSync(new URL('../src/components/portal-notices/notice-library.tsx',import.meta.url),'utf8');
assert.match(library,/admin\?Promise\.resolve\(\):markNoticesSeen\(user\.id/,'only a portal reader marks notices seen, never the office');
assert.match(library,/items\.filter\(i=>i\.published\)/,'a draft is never marked or counted');
console.log('Notice reach: only the notice\'s own audience counts, each person once; portal readers mark, the office never does; drafts never count.');
