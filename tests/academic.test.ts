import assert from 'node:assert/strict';
import {createBatchSchema,editBatchSchema,removeEnrollmentSchema,enrollSchema,attendanceEntrySchema,portalAccountSchema} from '../src/schemas/academic';
import {accountHolder,duplicateKeyField,isPortalRole} from '../src/lib/academic/portal-account';
import {assignedBatchFilter,batchTeacherIds} from '../src/lib/academic/batch-teachers';
import {Batch} from '../src/models/Academic';
import {Types} from 'mongoose';
const id='507f1f77bcf86cd799439011';
assert.equal(createBatchSchema.safeParse({titleBn:'অষ্টম শ্রেণি',titleEn:'Class Eight',grade:'8',teachers:[id],scheduleBn:'',scheduleEn:''}).success,true);
const other='507f1f77bcf86cd799439012';
const batchFields={titleBn:'সব বিষয়',titleEn:'All subjects',grade:'8',scheduleBn:'',scheduleEn:''};
assert.equal(createBatchSchema.safeParse({...batchFields,teachers:[id,other]}).success,true);
const scheduled={...batchFields,teachers:[id],classGroup:other,trialWeekdays:[0,3],trialStart:'16:00',trialEnd:'17:30'};
assert.equal(createBatchSchema.safeParse(scheduled).success,true);
for(const invalid of [{...scheduled,classGroup:''},{...scheduled,trialWeekdays:[0,0]},{...scheduled,trialWeekdays:[]},{...scheduled,trialEnd:'15:00'}])assert.equal(createBatchSchema.safeParse(invalid).success,false);

const math={subjectBn:'গণিত',subjectEn:'Mathematics',teachers:[id,other]};
const english={subjectBn:'ইংরেজি',subjectEn:'English',teachers:[other]};
assert.equal(createBatchSchema.safeParse({...batchFields,teachers:[id,other],subjectAssignments:[math,english]}).success,true);
assert.equal(createBatchSchema.parse({...batchFields,teachers:[id]}).subjectAssignments.length,0,'unmapped single-teacher batches still work');
for(const assignments of [
  [math,{...math,subjectEn:'Math'}], // same Bangla name
  [math,{...math,subjectBn:'পাটিগণিত'}], // same English name
  [{...math,teachers:[other]}], // cannot assign a teacher outside the batch
  [{...math,teachers:[]}],
  [{...math,teachers:[id,id]}],
  [{...math,subjectBn:' ',subjectEn:'A'}],
  Array(21).fill(math),
])assert.equal(createBatchSchema.safeParse({...batchFields,teachers:[id],subjectAssignments:assignments}).success,false);
assert.equal(editBatchSchema.safeParse({id,...batchFields,teachers:[id],subjectAssignments:[{...math,teachers:[other]}]}).success,false);
assert.equal(Batch.schema.path('subjectAssignments').options.default,undefined,'old batches must remain unmapped');
assert.equal(new Batch({...batchFields,teacher:id,teachers:[id],subjectAssignments:[{subjectBn:'গণিত',subjectEn:'Math',teachers:[]}]}).validateSync()?.name,'ValidationError');

for(const teachers of [[],[id,id],[id,'invalid'],Array(1001).fill(id)])
  assert.equal(createBatchSchema.safeParse({...batchFields,teachers}).success,false);
assert.equal(createBatchSchema.safeParse({...batchFields,teacher:id}).success,false,'new submissions must supply the selected teachers');
assert.equal(editBatchSchema.safeParse({id,...batchFields,teachers:[]}).success,false);
const primary=new Types.ObjectId(id),secondary=new Types.ObjectId(other);
assert.deepEqual(batchTeacherIds({teacher:primary}),[primary],'old single-teacher batches remain readable');
assert.deepEqual(batchTeacherIds({teacher:primary,teachers:[secondary]}),[secondary],'removed legacy primary must not regain access');
assert.deepEqual(batchTeacherIds({teacher:primary,teachers:[]}),[],'explicit empty list must fail closed');
assert.equal(Batch.schema.path('teachers').options.default,undefined,'legacy documents must not acquire a default empty array');
assert.deepEqual(assignedBatchFilter(id),{$or:[{teachers:id},{teachers:{$exists:false},teacher:id}]});
assert.equal(enrollSchema.safeParse({user:id,parent:'',grade:'4',school:'School',batch:id}).success,true);
assert.equal(attendanceEntrySchema.safeParse({student:id,batch:id,day:'2024-02-30',status:'present'}).success,false);
assert.equal(attendanceEntrySchema.safeParse({student:id,batch:id,day:'2099-01-01',status:'present'}).success,false);
assert.equal(attendanceEntrySchema.safeParse({student:id,batch:id,day:'2024-01-01',status:'present'}).success,true);
assert.equal(portalAccountSchema.safeParse({name:'Student Name',email:'test@example.com',password:'short',role:'student'}).success,false);
assert.equal(portalAccountSchema.safeParse({name:'Student Name',email:'test@example.com',password:'longstrongpassword',role:'superadmin'}).success,false);
assert.equal(portalAccountSchema.safeParse({name:'Student Name',email:'test@example.com',password:'longstrongpassword',role:'student'}).success,true);
assert.equal(portalAccountSchema.safeParse({name:'Student Name',email:'test@example.com',password:'longstrongpassword',role:'student',grade:'8',school:'School',batch:id}).success,true);
assert.equal(portalAccountSchema.safeParse({name:'Student Name',email:'test@example.com',password:'longstrongpassword',role:'student',grade:'8'}).success,false);
assert.equal(portalAccountSchema.safeParse({name:'Student Name',email:'test@example.com',password:'longstrongpassword',role:'student',batch:id}).success,false);
assert.equal(portalAccountSchema.safeParse({name:'A',email:'test@example.com',password:'longstrongpassword',role:'teacher'}).success,false);
assert.equal(portalAccountSchema.safeParse({name:'Teacher Name',email:'bad-email',password:'longstrongpassword',role:'teacher'}).success,false);
assert.equal(portalAccountSchema.safeParse({name:'Teacher Name',email:'test@example.com',password:'অ'.repeat(25),role:'teacher'}).success,false);
assert.equal(portalAccountSchema.safeParse({name:'Teacher Name',email:'test@example.com',password:'longstrongpassword',role:'teacher'}).success,true);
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
