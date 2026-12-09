import assert from 'node:assert/strict';
import {createBatchSchema,editBatchSchema,removeEnrollmentSchema,enrollSchema,examSchema,attendanceEntrySchema,markEntrySchema,portalAccountSchema} from '../src/schemas/academic';
import {accountHolder,duplicateKeyField,isPortalRole} from '../src/lib/academic/portal-account';
const id='507f1f77bcf86cd799439011';
assert.equal(createBatchSchema.safeParse({titleBn:'অষ্টম শ্রেণি',titleEn:'Class Eight',grade:'8',teacher:id,scheduleBn:'',scheduleEn:''}).success,true);
assert.equal(enrollSchema.safeParse({user:id,parent:'',grade:'4',school:'School',batch:id}).success,true);
assert.equal(examSchema.safeParse({titleBn:'পরীক্ষা',titleEn:'Exam',batch:id,maxMarks:0}).success,false);
assert.equal(attendanceEntrySchema.safeParse({student:id,batch:id,day:'2024-02-30',status:'present'}).success,false);
assert.equal(attendanceEntrySchema.safeParse({student:id,batch:id,day:'2099-01-01',status:'present'}).success,false);
assert.equal(attendanceEntrySchema.safeParse({student:id,batch:id,day:'2024-01-01',status:'present'}).success,true);
assert.equal(markEntrySchema.safeParse({student:id,exam:id,marks:-1}).success,false);
assert.equal(markEntrySchema.safeParse({student:id,exam:id,marks:''}).success,false);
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
const edited=editBatchSchema.parse({id,titleBn:'অষ্টম শ্রেণি',titleEn:'Class Eight',teacher:id,scheduleBn:'',scheduleEn:'',grade:'12'});assert.equal('grade' in edited,false);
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
