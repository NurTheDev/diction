import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {QR_BOX,qrModules,qrPath} from '../src/lib/qr';
import {classNumbers,contactPrefix,contactsFile,groupInvite,groupLabel,groupLinkOf,linkHolder,readWhatsappYear,whatsappChat,whatsappShare} from '../src/lib/classes/whatsapp-rules';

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

assert.equal(contactPrefix('8',2027),'DCC-8-27');assert.equal(contactPrefix('8',2027,'morning'),'DCC-8-M-27');assert.equal(contactPrefix('SSC',2027),'DCC-SSC-27');
const nine={number:'01722222222',name:'Karim, Tania',who:'guardian',state:'yes'} as const;
const file=contactsFile([{prefix:'DCC-8-M-27',rows:[...rows,{number:'01755555555',name:'A; B\nEND:VCARD',who:'other',state:'unknown'}]},{prefix:'DCC-9-D-27',rows:[nine]}],{student:'student',guardian:'guardian',other:'other'});
assert.equal(file.match(/^BEGIN:VCARD\r$/gm)?.length,4,'a number without WhatsApp is not in the file');
assert(!file.includes('01711111111')&&file.includes('TEL;TYPE=CELL:+8801722222222')&&file.includes('FN:DCC-8-M-27 DCC-9-D-27 Rahim\\, Karim\\, Tania (guardian)'));
assert(file.includes('A\\; B END:VCARD (other)'),'a name cannot break the file');
assert.equal(file.match(/^END:VCARD\r$/gm)?.length,4);

const day=`https://chat.whatsapp.com/${'d'.repeat(22)}`,both={whatsappLink:plain,whatsappShifts:[{shift:'day',link:day}]};
assert.deepEqual([groupLinkOf(both,'day'),groupLinkOf(both,'morning'),groupLinkOf(both,''),groupLinkOf({},'day')],[day,plain,plain,null],"a shift's own group, else the class's");

const sci=`https://chat.whatsapp.com/${'s'.repeat(22)}`,parts={...both,whatsappShifts:[...both.whatsappShifts,{shift:'day',group:'science' as const,link:sci}]};
assert.deepEqual([groupLinkOf(parts,'day','science'),groupLinkOf(parts,'day','arts'),groupLinkOf(parts,'night','science'),groupLinkOf(parts,'day')],[sci,day,plain,day],'the department, else the shift, else the class');
assert.deepEqual([linkHolder(parts,'day','science'),linkHolder(parts,'day','arts'),linkHolder(parts,'night','science')],[['day','science'],['day',''],['','']],'who was invited is kept where the link is');
assert.deepEqual([whatsappChat('01712345678','a & b',false),whatsappChat('01712345678','a & b',true)],['https://wa.me/8801712345678?text=a%20%26%20b','https://web.whatsapp.com/send?phone=8801712345678&text=a%20%26%20b']);
assert.equal(contactPrefix('9',2027,'morning','commerce'),'DCC-9-COM-M-27');
const words={morning:'Morning',day:'Day',evening:'Evening',night:'Night',science:'Science',commerce:'Commerce',arts:'Arts'};
assert.deepEqual([groupLabel('Class 9','day','arts',words),groupLabel('Class 9','','',words),groupLabel('Class 8','day','',words)],['Class 9, Arts (Day)','Class 9','Class 8 (Day)']);

assert.deepEqual([undefined,'2026','2027','2025','x'].map(asked=>readWhatsappYear(asked,{year:2026,month:12})),[2027,2026,2027,2027,2027],'in December the next year comes first');
assert.deepEqual([undefined,'2028','2027'].map(asked=>readWhatsappYear(asked,{year:2027,month:1})),[2027,2027,2027]);
assert.equal(whatsappShare('a & b\n?'),'https://wa.me/?text=a%20%26%20b%0A%3F');

// The QR maker was compared once with a well-known library and read back by a scanner; this is that picture.
const grid=qrModules(plain).map(row=>row.map(dark=>dark?1:0).join('')).join('\n');
assert.equal(createHash('sha256').update(grid).digest('hex'),'7d5d4dfb4e726e4fe5662a4b725bd66200396048c92200954fa0c2af09b912f6');
assert(QR_BOX===41&&qrPath(plain).startsWith('M'));assert.throws(()=>qrModules('x'.repeat(79)),RangeError);
console.log('Class WhatsApp rules passed: links per shift, one contact per number, marks, contacts file, year, QR.');
