import assert from 'node:assert/strict';
import {editBatchSchema,removeEnrollmentSchema,attendanceEntrySchema,portalAccountSchema} from '../src/schemas/academic';
import {accountHolder,duplicateKeyField,isPortalRole} from '../src/lib/academic/portal-account';
import {assignedBatchFilter,batchTeacherIds} from '../src/lib/academic/batch-teachers';
import {Batch} from '../src/models/Academic';
import {Types} from 'mongoose';
const id='507f1f77bcf86cd799439011';
assert.equal(editBatchSchema.safeParse({id,titleBn:'অষ্টম শ্রেণি',titleEn:'Class Eight',grade:'8',teachers:[id],scheduleBn:'',scheduleEn:''}).success,true);
const other='507f1f77bcf86cd799439012';
const batchFields={id,titleBn:'সব বিষয়',titleEn:'All subjects',grade:'8',scheduleBn:'',scheduleEn:''};
assert.equal(editBatchSchema.safeParse({...batchFields,teachers:[id,other]}).success,true);
const scheduled={...batchFields,teachers:[id],classGroup:other,trialWeekdays:[0,3],trialStart:'16:00',trialEnd:'17:30'};
assert.equal(editBatchSchema.safeParse(scheduled).success,true);
for(const invalid of [{...scheduled,classGroup:''},{...scheduled,trialWeekdays:[0,0]},{...scheduled,trialWeekdays:[]},{...scheduled,trialEnd:'15:00'}])assert.equal(editBatchSchema.safeParse(invalid).success,false);

const math={subjectBn:'গণিত',subjectEn:'Mathematics',teachers:[id,other]};
const english={subjectBn:'ইংরেজি',subjectEn:'English',teachers:[other]};
assert.equal(editBatchSchema.safeParse({...batchFields,teachers:[id,other],subjectAssignments:[math,english]}).success,true);
assert.equal(editBatchSchema.parse({...batchFields,teachers:[id]}).subjectAssignments.length,0,'unmapped single-teacher batches still work');
for(const assignments of [
  [math,{...math,subjectEn:'Math'}], // same Bangla name
  [math,{...math,subjectBn:'পাটিগণিত'}], // same English name
  [{...math,teachers:[other]}], // cannot assign a teacher outside the batch
  [{...math,teachers:[]}],
  [{...math,teachers:[id,id]}],
  [{...math,subjectBn:' ',subjectEn:'A'}],
  Array(21).fill(math),
])assert.equal(editBatchSchema.safeParse({...batchFields,teachers:[id],subjectAssignments:assignments}).success,false);
assert.equal(editBatchSchema.safeParse({...batchFields,teachers:[id],subjectAssignments:[{...math,teachers:[other]}]}).success,false);
assert.equal(Batch.schema.path('subjectAssignments').options.default,undefined,'old batches must remain unmapped');
assert.equal(new Batch({titleBn:'সব বিষয়',titleEn:'All subjects',grade:'8',teacher:id,teachers:[id],subjectAssignments:[{subjectBn:'গণিত',subjectEn:'Math',teachers:[]}]}).validateSync()?.name,'ValidationError');

for(const teachers of [[],[id,id],[id,'invalid'],Array(1001).fill(id)])
  assert.equal(editBatchSchema.safeParse({...batchFields,teachers}).success,false);
assert.equal(editBatchSchema.safeParse({...batchFields,teacher:id}).success,false,'new submissions must supply the selected teachers');
assert.equal(editBatchSchema.safeParse({...batchFields,teachers:[]}).success,false);
const primary=new Types.ObjectId(id),secondary=new Types.ObjectId(other);
assert.deepEqual(batchTeacherIds({teacher:primary}),[primary],'old single-teacher batches remain readable');
assert.deepEqual(batchTeacherIds({teacher:primary,teachers:[secondary]}),[secondary],'removed legacy primary must not regain access');
assert.deepEqual(batchTeacherIds({teacher:primary,teachers:[]}),[],'explicit empty list must fail closed');
assert.equal(Batch.schema.path('teachers').options.default,undefined,'legacy documents must not acquire a default empty array');
assert.deepEqual(assignedBatchFilter(id),{$or:[{teachers:id},{teachers:{$exists:false},teacher:id}]});
assert.equal(attendanceEntrySchema.safeParse({student:id,batch:id,day:'2024-02-30',status:'present'}).success,false);
assert.equal(attendanceEntrySchema.safeParse({student:id,batch:id,day:'2099-01-01',status:'present'}).success,false);
assert.equal(attendanceEntrySchema.safeParse({student:id,batch:id,day:'2024-01-01',status:'present'}).success,true);
const login={name:'Teacher Name',email:'test@example.com',role:'teacher'};
const parentLogin={...login,role:'parent',phone:'+880 1712-345678'};
assert.equal(portalAccountSchema.safeParse(login).success,true,'a teacher login needs no number');
assert.equal(portalAccountSchema.safeParse({...login,email:'',phone:'01712345678'}).success,true,'a mobile number alone is enough to sign in');
assert.equal('password' in portalAccountSchema.parse({...login,password:'chosen-by-the-office'}),false,'the site makes the first password, a typed one is ignored');
for(const bad of [{email:'',phone:''},{name:'A'},{email:'bad-email'},{role:'superadmin'},{role:'student'},{phone:'12345'},{phone:'abc'}])
  assert.equal(portalAccountSchema.safeParse({...login,...bad}).success,false,JSON.stringify(bad));
assert.equal(portalAccountSchema.parse(parentLogin).phone,'01712345678','the number is saved the way a guardian number is');
assert.equal(portalAccountSchema.parse({...parentLogin,phone:'০১৭১২৩৪৫৬৭৮'}).phone,'01712345678');
for(const phone of ['',undefined])assert.equal(portalAccountSchema.safeParse({...parentLogin,phone}).success,false,'a parent login without a number could never see a child');
const edited=editBatchSchema.parse({id,titleBn:'অষ্টম শ্রেণি',titleEn:'Class Eight',teachers:[id],scheduleBn:'',scheduleEn:'',grade:'12'});assert.equal('grade' in edited,false);
assert.equal(removeEnrollmentSchema.safeParse({student:id,batch:'invalid'}).success,false);

/* A duplicate-key code only names a field when the write we asked for caused it. The same code is
   what an index build refuses with when the collection already holds two rows of one value, and that
   is a different failure: blaming the brand-new email for it is the bug this proves closed. */
assert.equal(duplicateKeyField({code:11000,keyPattern:{email:1}}),'email');
assert.equal(duplicateKeyField({code:11000,keyPattern:{phone:1}}),'phone');
assert.equal(duplicateKeyField({cause:{code:11000,keyPattern:{email:1}}}),'email');
assert.equal(duplicateKeyField(Object.assign(new Error('Index build failed: users.phone_1 dup key'),{code:11000,keyPattern:{phone:1}})),null,'an index build is never the email we typed');
assert.equal(duplicateKeyField({code:11000,keyPattern:{}}),null);
assert.equal(duplicateKeyField({code:2,keyPattern:{email:1}}),null);
assert.equal(duplicateKeyField(new Error('boom')),null);
assert.equal(duplicateKeyField(null),null);
assert.deepEqual(accountHolder({name:'Preston Cote',role:'parent',email:'xagin@example.test',deletedAt:new Date()}),{name:'Preston Cote',role:'parent',email:'xagin@example.test',binned:true},'a binned holder is named so the form can point at the bin');
assert.equal(accountHolder({name:'Preston Cote',role:'parent',email:'xagin@example.test',deletedAt:null})?.binned,false);
assert.equal(accountHolder({name:'',role:'parent',email:'xagin@example.test'}),null,'an unnamed holder is not actionable');
assert.equal(accountHolder({name:'Preston Cote',role:'parent'}),null,'without the email there is no record to open');
assert.equal(accountHolder(null),null);
assert.equal(isPortalRole('teacher'),true);
assert.equal(isPortalRole('parent'),true);
assert.equal(isPortalRole('staff'),false);
console.log('Academic validation tests passed.');
