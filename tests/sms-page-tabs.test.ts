import assert from 'node:assert/strict';
import {createTranslator} from 'next-intl';
import bnMessages from '../src/messages/bn.json';
import enMessages from '../src/messages/en.json';
import {smsHistoryPage,smsPageTabs} from '../src/lib/center/sms-page-tabs';

const all=['send','history','templates','settings'];
assert.deepEqual(smsPageTabs({},true,true),{allowedTabs:all,tab:'send',historyView:'messages'});
assert.deepEqual(smsPageTabs({tab:'history',view:'batches'},true,true).historyView,'batches');
for(const key of ['batch','status','template','q'] as const){
  assert.equal(smsPageTabs({[key]:'test',tab:'send',view:'batches'},true,true).tab,'history',
    `legacy ?${key}= link opens the audit instead of the compose screen`);
  assert.equal(smsPageTabs({[key]:'test',view:'batches'},true,true).historyView,'messages');
}
assert.deepEqual(smsPageTabs({tab:'settings'},true,false).allowedTabs,['send','history']);
assert.equal(smsPageTabs({tab:'settings'},true,false).tab,'send','no settings link for unprivileged writers');
assert.equal(smsPageTabs({},false,false).tab,'history','readers start at the only permitted view');
assert.deepEqual(smsPageTabs({tab:'settings'},false,true).allowedTabs,['history'],
  'removing SMS write permission also hides its settings and template editors');
assert.deepEqual(smsPageTabs({tab:'unexpected'},true,true).allowedTabs,all);
assert.equal(smsPageTabs({tab:'unexpected'},true,true).tab,'send');
for(const value of ['',undefined,'-1','1.5','abc','999999999999999'])
  assert.equal(smsHistoryPage(value),value==='999999999999999'?10000:1);
assert.equal(smsHistoryPage('2'),2);
// Both the new-template and edit-template forms render this without interpolation values.
for(const [locale,messages] of [['bn',bnMessages],['en',enMessages]] as const){
  const t=createTranslator({locale,messages,namespace:'sms'});
  const help=t('dialog.namedBlankHelp');
  assert.ok(help.includes('{date}')&&help.includes('{occasion}'),
    `${locale} template help renders literal example chips without FORMATTING_ERROR`);
}
console.log('SMS tabs: task-first default, permission-safe sections, legacy audit links and bounded pages.');
