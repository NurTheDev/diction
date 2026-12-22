import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {classLabelText} from '../src/components/admin/class-select';
import en from '../src/messages/en.json';
import bn from '../src/messages/bn.json';

const at=new Date('2026-12-22T06:00:00Z');
const t=(catalog:typeof en)=>(key:string,params?:Record<string,string>)=>{
  const parts=key.split('.');
  let value:unknown=catalog.leads;
  for(const part of parts)value=(value as Record<string,unknown>)[part];
  assert.equal(typeof value,'string',`translated ${key}`);
  return (value as string).replace(/\{(\w+)\}/g,(_,field:string)=>params?.[field]||'');
};
assert.equal(classLabelText('8',t(en),'en','en',at),'Class 8');
assert.equal(classLabelText('8',t(bn),'bn','bn',at),'শ্রেণি ৮');
assert.equal(classLabelText('SSC 2027',t(en),'en','en',at),'SSC 2027 (now Class 10)');
assert.equal(classLabelText('HSC 2028',t(bn),'bn','bn',at),'এইচএসসি ২০২৮ (এখন শ্রেণি ১১)');
assert.equal(classLabelText('SSC 2026',t(en),'en','en',at),'SSC 2026 (exam year)');
assert.equal(classLabelText('Old 10',t(en),'en','en',at),'Old 10');
assert.equal(classLabelText('SSC 2025',t(en),'en','en',at),'SSC 2025');
const ui=readFileSync('src/components/admin/class-select.tsx','utf8');
assert.ok(ui.includes('value&&!options.has(value)'),'old saved values remain selectable');
assert.ok(ui.includes('maxLength={60}'),'custom names are limited to 60 characters');
assert.ok(ui.includes('name={typing?undefined:name}'),'the select and custom input never submit two class labels');
console.log('Class label picker keeps old and custom values, and labels regular/exam batches in both languages.');
