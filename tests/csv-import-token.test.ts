import assert from 'node:assert/strict';
import {checkPreviewToken,fileHash,previewToken} from '../src/lib/admin/csv-import';
import {importKinds,importTemplate,parseImport} from '../src/lib/admin/csv-import-format';
import {Lead} from '../src/models/Lead';
import {CenterClassGroup,CenterStudent} from '../src/models/CenterRecords';
import {TeacherCandidate} from '../src/models/TeacherCandidate';
import {TeacherContent} from '../src/models/PublicContent';

process.env.NEXTAUTH_SECRET='test-only-not-a-real-secret';
const plan=[{row:2,identity:'ST-1',patch:{studentId:'ST-1'},issues:[],action:'create' as const}];
const hash=fileHash('csv-body');
const token=previewToken(hash,'actor-id','students',plan);
assert.equal(checkPreviewToken(token,hash,'actor-id','students',plan),true);
assert.equal(checkPreviewToken(token,fileHash('different-csv'),'actor-id','students',plan),false);
assert.equal(checkPreviewToken(token,hash,'another-actor','students',plan),false);
assert.equal(checkPreviewToken(token,hash,'actor-id','visitors',plan),false);
assert.equal(checkPreviewToken(token,hash,'actor-id','students',[{...plan[0],action:'update'}]),false);
assert.equal(checkPreviewToken(token.slice(0,-1)+(token.endsWith('0')?'1':'0'),hash,'actor-id','students',plan),false);
const models={visitors:Lead,students:CenterStudent,classes:CenterClassGroup,candidates:TeacherCandidate,faculty:TeacherContent};
for(const kind of importKinds){
  const example=importTemplate(kind).replace('PASTE_CLASS_ID','507f1f77bcf86cd799439011');
  const data=parseImport(kind,example)[0].patch;
  if(kind==='students'){
    data.feeHistory=[{effectiveFrom:data.startMonth,amount:1000}];
    data.classHistory=[{classGroup:data.classGroup,name:{bn:'Example class',en:'Example class'},effectiveFrom:data.startMonth}];
  }
  const document=new models[kind](data as never);
  assert.equal(document.validateSync(),undefined,`${kind} example matches the actual Mongoose schema`);
}
console.log('CSV preview approval: bound to file, operator, dataset and plan; all five templates validate against their models.');
