// @ts-nocheck -- MongoDB integration: the real admission action, with only the login, texts and page cache replaced.
/** Admit a visitor from a running trial, or directly. One visitor becomes one student, never two. */
import assert from 'node:assert/strict';
import Module,{createRequire} from 'node:module';
import mongoose from 'mongoose';
import {MongoMemoryReplSet} from 'mongodb-memory-server';

/* Who is pressing Save. `write` is the Students "write" grant. */
const who={id:'',role:'admin',write:true};
const stubs={
  '@/lib/admin/guard':{
    getFeaturePermission:async()=>who.role!=='staff'||who.write?{...who}:null,
    requireAdmin:async()=>{if(who.role==='staff')throw Error('UNAUTHORIZED');return {...who}},
    requireFeaturePermission:async()=>({...who}),
  },
  'next/cache':{revalidatePath(){},revalidateTag(){}},
  'next-intl/server':{getTranslations:async()=>key=>key},
};
const load=Module._load;
Module._load=function(id,...rest){return stubs[id]||load.call(this,id,...rest)};
const need=createRequire(__filename);

async function run(){
  Object.assign(process.env,{NEXTAUTH_SECRET:'test-only-secret-not-for-production-0000',NEXTAUTH_URL:'http://localhost:3000'});
  const mongo=await MongoMemoryReplSet.create({replSet:{count:1}});
  process.env.MONGODB_URI=mongo.getUri();
  await mongoose.connect(mongo.getUri(),{dbName:'lead_admit_test'});
  try{
    const {createCenterStudent}=need('../src/actions/center-students');
    const {Lead}=need('../src/models/Lead'),{LeadTrial}=need('../src/models/LeadTrial'),{User}=need('../src/models/User');
    const {Batch,Student}=need('../src/models/Academic'),{CenterClassGroup,CenterStudent,CenterPayment}=need('../src/models/CenterRecords');
    const actor=await User.create({name:'Desk',role:'admin',active:true,passwordHash:'not-a-real-login'});who.id=String(actor._id);
    const klass=name=>CenterClassGroup.create({name:{bn:name,en:name},academicYear:2026,active:true});
    const batch=(group,title)=>Batch.create({titleBn:title,titleEn:title,grade:'8',classGroup:group._id,teacher:actor._id,teachers:[actor._id],active:true});
    const [one,two,none]=[await klass('Class 8'),await klass('Class 9'),await klass('Class 7')];
    const eight=await batch(one,'Eight A');await batch(two,'Nine A');await batch(two,'Nine B');
    let count=0;
    const visitor=async()=>{count++;const phone=`0171234${String(5000+count)}`,second=`0181234${String(5000+count)}`;
      return {phone,second,lead:await Lead.create({leadId:`V-ADMIT-${count}`,date:'2026-12-01',studentName:`Learner ${count}`,phones:[phone,second].map(n=>({original:n,normalized:n}))})}};
    const trialOf=async(lead,group,extra={})=>{
      const trial=await LeadTrial.create({lead:lead._id,classGroup:group._id,createdBy:actor._id,feedbackTokenHash:'old-link',
        days:[{date:'2026-12-01',present:true},{date:'2026-12-02'},{date:'2026-12-05'}],...extra});
      await Lead.updateOne({_id:lead._id},{$set:{trialProgram:trial._id,status:'trial_booked'}});return trial};
    const save=(lead,group,phone,more={})=>{const form=new FormData();
      for(const [k,v] of Object.entries({sourceLead:String(lead._id),nameBn:lead.studentName,nameEn:'',email:'',classGroup:String(group._id),examShift:'',roll:'',school:'',guardianName:'Guardian',guardianPhone:phone,
        studentPhone:'',altPhone:'',address:'',dob:'',admissionDate:'2026-12-02',startYear:'2027',startMonth:'1',monthlyFee:'1500',notes:'',...more}))form.set(k,v);
      return createCenterStudent({status:'idle'},form)};
    const fresh=async lead=>({lead:await Lead.findById(lead._id).lean(),trial:await LeadTrial.findOne({lead:lead._id}).lean()});

    // One day of a three-day trial is done, no feedback at all: admission works and joins the trial's batch.
    Object.assign(who,{role:'staff',write:true});
    const a=await visitor();await trialOf(a.lead,one,{batch:eight._id});
    assert.equal(await CenterStudent.countDocuments({}),0,'a trial makes no student');
    assert.equal(await CenterPayment.countDocuments({}),0,'a trial makes no fee record');
    const first=await save(a.lead,one,a.phone);
    assert.equal(first.status,'ok','staff with Students write admits after day 1');
    assert.ok(first.credentials.temporaryPassword,'the one-time login is still returned');
    let now=await fresh(a.lead);
    assert.equal(now.lead.status,'admitted');assert.equal(String(now.lead.student),first.studentId);assert.ok(now.lead.convertedAt);
    assert.equal(now.trial.status,'enrolled');assert.equal(String(now.trial.student),first.studentId);
    assert.equal(now.trial.feedbackTokenHash,'','the private feedback link stops working');
    const student=await CenterStudent.findById(first.studentId).lean();
    assert.deepEqual([student.startMonth.year,student.startMonth.month,student.feeHistory.length,student.feeHistory[0].amount],[2027,1,1,1500],'fees begin in the start month, not on a trial day');
    assert.equal(await CenterPayment.countDocuments({}),0,'admission writes no payment by itself');
    const seat=await Student.findOne({user:student.portalAccount}).lean();
    assert.deepEqual(seat.batches.map(String),[String(eight._id)],'the student joins the regular batch by itself');
    assert.equal((await save(a.lead,one,a.phone,{nameBn:'Another name'})).status,'conflict','a second admission of the same visitor is refused');
    assert.equal(await CenterStudent.countDocuments({}),1);

    // An old saved "ready" trial, admitted through the visitor's second number.
    const b=await visitor();await trialOf(b.lead,one,{batch:eight._id,status:'ready'});
    assert.equal((await save(b.lead,one,'01999999999')).status,'conflict','a stranger’s number means the wrong visitor is open');
    assert.equal((await save(b.lead,one,b.second)).status,'ok','any saved number of the visitor will do');

    // The class chosen on the form wins, and brings its own only batch, or none.
    const c=await visitor();await trialOf(c.lead,none);
    assert.equal((await save(c.lead,one,c.phone)).status,'ok');now=await fresh(c.lead);
    assert.deepEqual([String(now.trial.classGroup),String(now.trial.batch)],[String(one._id),String(eight._id)]);
    const d=await visitor();await trialOf(d.lead,one,{batch:eight._id});
    const wide=await save(d.lead,two,d.phone);now=await fresh(d.lead);
    assert.equal(wide.status,'ok','two running batches never stop an admission');
    assert.deepEqual([String(now.trial.classGroup),now.trial.batch],[String(two._id),null]);
    assert.equal(await Student.countDocuments({user:(await CenterStudent.findById(wide.studentId).lean()).portalAccount}),0);

    // Permission, and a trial that was closed.
    const e=await visitor();await trialOf(e.lead,one);who.write=false;
    await assert.rejects(save(e.lead,one,e.phone),/UNAUTHORIZED/,'staff without the grant is refused');
    who.write=true;await LeadTrial.updateOne({lead:e.lead._id},{$set:{status:'declined'}});
    assert.equal((await save(e.lead,one,e.phone)).status,'conflict','a closed trial is opened again first');

    // No trial at all: the admins only.
    const f=await visitor();
    assert.equal((await save(f.lead,one,f.phone)).status,'conflict','staff still needs a trial');
    who.role='admin';
    assert.equal((await save(e.lead,one,e.phone)).status,'conflict','not even an admin steps over a closed trial');
    const tabs=await Promise.all([save(f.lead,one,f.phone),save(f.lead,one,f.phone,{nameBn:'Second tab'})]);
    assert.deepEqual(tabs.map(r=>r.status).sort(),['conflict','ok'],'two tabs make one student');
    assert.equal(await CenterStudent.countDocuments({guardianPhone:f.phone}),1);
    now=await fresh(f.lead);
    assert.equal(now.lead.status,'admitted');assert.equal(now.lead.notes.at(-1).text.startsWith('directNote'),true,'the note does not talk about a trial');
    const g=await visitor();await Lead.updateOne({_id:g.lead._id},{$set:{admission:new mongoose.Types.ObjectId()}});
    assert.equal((await save(g.lead,one,g.phone)).status,'conflict','a visitor with an admission form keeps that path');
    assert.equal(await User.countDocuments({role:'student'}),await CenterStudent.countDocuments({}),'one login for each student, none left over');
    console.log('Admission from a visitor: any open trial, any saved number, class and batch by itself, one student each, permissions kept.');
  }finally{await mongoose.disconnect();await mongo.stop()}
}
run().catch(e=>{console.error(e);process.exitCode=1});
