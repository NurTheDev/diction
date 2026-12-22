import assert from 'node:assert/strict';
import {admissionClassSuggestions} from '../src/lib/center/admission-class-suggestions';
const classes=[
 {id:'current',level:'Class 9',name:{bn:'নবম শ্রেণি',en:'Class Nine'}},
 {id:'other-year',level:'নবম শ্রেণি',name:{bn:'নবম - অন্য বছর',en:'Other session'}},
 {id:'english-word',name:{bn:'অন্য',en:'Class Nine'}},
 {id:'ten',level:'Class 10',name:{bn:'দশম শ্রেণি',en:'Class Ten'}},
 {id:'nineteen',level:'Class 19',name:{bn:'উনিশ',en:'Class 19'}},
 {id:'ssc',level:'SSC',name:{bn:'এসএসসি',en:'SSC'}},
];
assert.deepEqual(admissionClassSuggestions('9',classes),['current','other-year','english-word'],'all active grade matches may be suggested; year is not silently narrowed');
assert.deepEqual(admissionClassSuggestions('10',classes),['ten']);
assert.deepEqual(admissionClassSuggestions('4',[{id:'four',name:{bn:'চতুর্থ',en:'Class 4'}}]),['four']);
assert.deepEqual(admissionClassSuggestions('9',classes.filter(c=>c.id==='ssc')),[],'no inferred SSC match');
assert.deepEqual(admissionClassSuggestions('99',classes),[]);
assert.deepEqual(admissionClassSuggestions('2',[{id:'two',name:{bn:'দ্বিতীয় শ্রেণি',en:'Class Two'}}]),['two'],'classes 1–3 are offered too');
console.log('Admission grade: exact numeric, English word or translated class-level match; ambiguous sessions stay visible, unrelated grades and SSC are not guessed.');
