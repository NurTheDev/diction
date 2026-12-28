import assert from 'node:assert/strict';
import {classNumbers,contactPrefix,contactsFile,groupInvite} from '../src/lib/classes/whatsapp-rules';

const code='AbCdEfGhIjKlMnOpQrStUv',plain=`https://chat.whatsapp.com/${code}`;
for(const typed of [plain,`${plain}/`,`${plain}?mode=ac_t`,`chat.whatsapp.com/${code}`,`https://chat.whatsapp.com/invite/${code}`,`  ${plain} `])assert.equal(groupInvite(typed),plain,typed);
for(const wrong of ['','https://wa.me/8801712345678','javascript:alert(1)',`https://chat.whatsapp.com.evil.test/${code}`,`https://evil.test/?u=${plain}`,'https://chat.whatsapp.com/short',`${plain} <script>`])assert.equal(groupInvite(wrong),null,wrong);

const rows=classNumbers([
  {name:'Rahim',studentPhone:'01711111111',guardianPhone:'01722222222',noWhatsapp:['01711111111']},
  {name:'Karim',guardianPhone:'01722222222',altPhone:'01733333333',hasWhatsapp:['01733333333']},
  {name:'Salma',studentPhone:'01744444444',guardianPhone:''},
],new Set(['01711111111','01722222222']));
assert.deepEqual(rows,[
  {number:'01711111111',name:'Rahim',who:'student',state:'no'},
  {number:'01744444444',name:'Salma',who:'student',state:'unknown'},
  {number:'01722222222',name:'Rahim, Karim',who:'guardian',state:'yes'},
  {number:'01733333333',name:'Karim',who:'other',state:'yes'},
],'each number once; a mark made by hand wins over the visitor record');

assert.equal(contactPrefix('8',2027),'DCC-8-27');assert.equal(contactPrefix('SSC',2027),'DCC-SSC-27');
const file=contactsFile([...rows,{number:'01755555555',name:'A; B\nEND:VCARD',who:'other',state:'unknown'}],'DCC-8-27',{student:'student',guardian:'guardian',other:'other'});
assert.equal(file.match(/^BEGIN:VCARD\r$/gm)?.length,4,'a number without WhatsApp is not in the file');
assert(!file.includes('01711111111')&&file.includes('TEL;TYPE=CELL:+8801722222222')&&file.includes('FN:DCC-8-27 Rahim\\, Karim (guardian)'));
assert(file.includes('A\\; B END:VCARD (other)'),'a name cannot break the file');
assert.equal(file.match(/^END:VCARD\r$/gm)?.length,4);
console.log('Class WhatsApp rules passed: links, one contact per number, marks, contacts file.');
