/** The exam spreadsheet on a real database: a month to start from, the address the sheet calls, a draft, and starting it. */
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import {MongoMemoryReplSet} from 'mongodb-memory-server';
import {CenterClassGroup,CenterExam,CenterStudent} from '../src/models/CenterRecords';
import {CenterExamRoutine} from '../src/models/CenterExamRoutine';
import {RoutineSheet} from '../src/models/RoutineSheet';
import {MasterRoutine} from '../src/models/Routine';
import {SAVED_SHIFT_WORDS} from '../src/lib/classes/class-shared';
import {notSitting} from '../src/lib/exams/subject-plan';
import {applyExamSheet,askedMonth,checkExamSheet,examSheetState,startExamSheet} from '../src/lib/exam-routine/sheet';
import {keepDraft,linkSheet,sheetKnows} from '../src/lib/routine/sheet';
import {restoreRecord} from '../src/lib/admin/recycle';

const scheduleFor=async(classGroup:string,shift:string,month:string)=>(await CenterExamRoutine.find({classGroup,shift,month}).sort({date:1,subjectKey:1}).lean<{_id:unknown;exam:mongoose.Types.ObjectId;date:string;subject:string;syllabus:string;fullMarks:number;passMarks:number;groups:string[]}[]>()).map(row=>({...row,id:String(row._id)}));
async function run():Promise<void>{
  /* ── which month somebody asks for ── */
  const asked=(typed:string,today='2027-01-20')=>askedMonth(typed,today);
  assert.deepEqual(['','2','2/2027','2027-02','Feb','February 2027','২/২০২৭'].map(typed=>asked(typed)),Array(7).fill('2027-02'));
  assert.deepEqual([asked('','2027-01-05'),asked('','2026-12-25'),asked('1','2026-12-25')],['2027-01','2027-01','2027-01']);
  assert.deepEqual(['12/2026','13','hello','13/2027'].map(typed=>asked(typed)),['','','','']);

  const mongo=await MongoMemoryReplSet.create({replSet:{count:1}});
  process.env.MONGODB_URI=mongo.getUri();process.env.NEXTAUTH_SECRET='exam-sheet-test-secret-0123456789abcdef';process.env.NEXTAUTH_URL='http://localhost:3000';
  try{
    await mongoose.connect(mongo.getUri());await CenterExamRoutine.init();
    // A month that is always ahead of the day the test runs on.
    const now=new Date(),ahead=new Date(Date.UTC(now.getUTCFullYear(),now.getUTCMonth()+2,1)),month=ahead.toISOString().slice(0,7),[year,mm]=month.split('-'),day=(number:number)=>`${number}/${Number(mm)}/${year}`,iso=(number:number)=>`${month}-${String(number).padStart(2,'0')}`;
    const actor=String(new mongoose.Types.ObjectId()),[MORNING]=SAVED_SHIFT_WORDS;
    const [five,nine]=await CenterClassGroup.create([
      {name:{bn:'পঞ্চম শ্রেণি',en:'Class 5'},level:'5',academicYear:Number(year),shifts:['morning','day'],shift:MORNING,active:true},
      {name:{bn:'নবম শ্রেণি',en:'Class 9'},level:'9',academicYear:Number(year),shifts:['morning'],shift:MORNING,active:true}]);
    const c5=String(five._id),c9=String(nine._id);
    await MasterRoutine.create({classGroup:c5,shift:MORNING,weekday:2,dayType:'exam',periods:[]});
    const [sci,com]=await CenterStudent.create(['science','commerce'].map((group,index)=>({name:{bn:`ছাত্র ${index}`,en:`Student ${index}`},classGroup:nine._id,examShift:'morning',group,status:'active',roll:String(index+1),studentId:`S-${index}`,phone:`0170000000${index}`,startMonth:{year:Number(year),month:1},feeHistory:[{effectiveFrom:{year:Number(year),month:1},amount:1000}]})));

    /* ── a fresh month: every class, the exam days of its own weekly routine ── */
    const fresh=await startExamSheet(month),titles=fresh.grid.flat().filter(text=>/^Class \d/.test(text));
    assert.match(fresh.title,new RegExp(`^[A-Z][a-z]+ ${year}$`));
    assert.deepEqual(titles,['Class 5 (Morning)','Class 9 (Morning)','Class 9 (Morning) BS','Class 9 (Morning) Arts','Class 5 (Day)']);
    const filled=await checkExamSheet(fresh.grid);
    assert.deepEqual(filled.marks.filter(mark=>mark.kind==='error'),[]);
    const five1=filled.changes.find(row=>row.classId===c5&&row.shift==='morning');
    assert.ok(five1&&five1.added.length>5&&five1.added.every(line=>new Date(`${line.date}T00:00:00Z`).getUTCDay()===2),'the subjects stand on the exam day of the class');
    assert.equal(await CenterExamRoutine.countDocuments(),0,'neither making nor checking writes an exam');

    /* ── the token is this sheet's own ── */
    const first=await linkSheet(actor,'exams'),token=await linkSheet(actor,'exams'),week=await linkSheet(actor);
    assert.deepEqual([await sheetKnows(first,'exams'),await sheetKnows(token,'exams'),await sheetKnows(token),await sheetKnows(week,'exams'),await sheetKnows(week)],[false,true,false,false,true]);
    const {POST}=await import('../src/app/api/exam-sheet/route');
    const call=async(body:unknown)=>{const answer=await POST(new Request('http://localhost:3000/api/exam-sheet',{method:'POST',body:JSON.stringify(body)}));return {status:answer.status,body:await answer.json()}};
    const table=(title:string,...lines:string[][])=>[['Diction Coaching Center','',''],['Monthly Exam Routine','',''],[title,'',''],['Date','Subject','Syllabus'],...lines.map(line=>[line[0],line[1]||'',line[2]||'']),['','','']];
    const beside=(...tables:string[][][])=>Array.from({length:Math.max(...tables.map(rows=>rows.length))},(_,row)=>tables.flatMap(rows=>[...rows[row]||['','',''],'']));
    const month1=beside(table('Class 5 (Morning)',[day(3),'Bangla','Poem 1'],[day(10),'Math 100/33'],[day(17),'GS','Chapter 2']),
      table('Class 9 (Morning)',[day(4),'Math','Chapter 1'],[day(11),'Physics'],[day(18),'Bangla']),table('Class 9 (Morning) BS',[day(4),'Math','Chapter 2'],[day(11),'Finance'],[day(18),'Bangla']));
    const ask={token,action:'check',locale:'en',month:'',grid:month1};
    assert.equal((await call({...ask,token:week})).status,401);assert.equal((await call({...ask,action:'apply'})).status,400);assert.equal((await call({...ask,action:'start',month:'1/2020'})).status,422);
    assert.equal((await call({...ask,action:'start',month:`${mm}/${year}`})).body.title,fresh.title);
    const ok=await call(ask);assert.deepEqual([ok.status,ok.body.errors,ok.body.lines],[200,0,8]);
    assert.equal((await examSheetState()).draft,null,'a check leaves nothing behind');

    /* ── a mistake arrives, is explained, and cannot be started ── */
    const wrong=month1.map(row=>[...row]);wrong[2][0]='Class 55 (Morning)';
    const bad=await call({...ask,action:'send',grid:wrong});
    assert.deepEqual([bad.body.errors,bad.body.url],[1,'http://localhost:3000/en/admin/students/exam-routine/sheet']);assert.match(bad.body.marks[0].note,/“Class 55 \(Morning\)”/);
    assert.deepEqual(await applyExamSheet({sign:(await examSheetState()).draft!.sign,actor}),{status:'errors'});

    /* ── the real thing ── */
    await call({...ask,action:'send'});
    let state=await examSheetState();
    assert.deepEqual(await applyExamSheet({sign:'0'.repeat(64),actor}),{status:'changed'},'what was not on the screen is not started');
    assert.deepEqual(await applyExamSheet({sign:state.draft!.sign,actor}),{status:'ok',exams:8});
    assert.equal((await examSheetState()).draft,null);assert.deepEqual(await applyExamSheet({sign:'',actor}),{status:'none'});
    const rows=await scheduleFor(c9,'morning',month);
    assert.deepEqual(rows.map(row=>[row.date,row.subject,row.groups.join('+')]).sort(),[[iso(4),'গণিত','commerce'],[iso(4),'গণিত','science+arts'],[iso(11),'পদার্থবিজ্ঞান',''],[iso(11),'ফিন্যান্স ও ব্যাংকিং',''],[iso(18),'বাংলা','']].sort());
    assert.deepEqual((await scheduleFor(c5,'morning',month)).map(row=>[row.subject,row.fullMarks,row.passMarks,row.syllabus]),[['বাংলা',30,10,'Poem 1'],['গণিত',100,33,''],['সাধারণ বিজ্ঞান',30,10,'Chapter 2']]);
    assert.equal(await CenterExam.countDocuments({status:'draft'}),8,'each has its own mark sheet, and no result is out');
    const maths=rows.filter(row=>row.subject==='গণিত'),out=await notSitting(rows.map(row=>row.exam),[c9]);
    const away=(groups:string)=>out.get(String(maths.find(row=>row.groups.join()===groups)!.exam))||[];
    assert.deepEqual([away('science,arts'),away('commerce')],[[String(com._id)],[String(sci._id)]],'each department sits its own Mathematics only');
    assert.deepEqual((await checkExamSheet((await startExamSheet(month)).grid)).changes,[],'the next fresh tab is what was started');

    /* ── later: one exam moves, one goes, one is new, one has its result out, a syllabus written on the website stays ── */
    const five2=await scheduleFor(c5,'morning',month),line=(subject:string)=>five2.find(row=>row.subject===subject)!;
    await CenterExamRoutine.updateOne({_id:line('গণিত').id},{$set:{syllabus:'from the website'},$inc:{revision:1}});
    await CenterExam.updateOne({_id:line('বাংলা').exam},{$set:{status:'published'}});
    await keepDraft(beside(table('Class 5 (Morning)',[day(12),'Math'],[day(24),'English','Unit 4'])),[],'exams');
    state=await examSheetState();
    const [change]=state.draft!.check.changes;
    assert.deepEqual([state.draft!.check.changes.length,change.added.length,change.edited.length,change.removed.length,state.draft!.check.kept.length],[1,1,1,1,1]);
    assert.deepEqual(await applyExamSheet({sign:state.draft!.sign,actor}),{status:'ok',exams:3});
    assert.deepEqual((await scheduleFor(c5,'morning',month)).map(row=>[row.date,row.subject,row.fullMarks,row.syllabus]),[[iso(3),'বাংলা',30,'Poem 1'],[iso(12),'গণিত',100,'from the website'],[iso(24),'ইংরেজি',30,'Unit 4']]);
    assert.equal((await CenterExam.findById(line('গণিত').exam).lean<{date:string}>())!.date,iso(12),'the mark sheet moves along');
    assert.equal((await scheduleFor(c9,'morning',month)).length,5,'a class that is not in the tab stays as it is');
    await restoreRecord('centerExam',String(line('সাধারণ বিজ্ঞান').exam),actor);
    assert.ok((await scheduleFor(c5,'morning',month)).some(row=>row.subject==='সাধারণ বিজ্ঞান'),'an exam that went out comes back from the bin with its line');
    assert.ok((await RoutineSheet.findOne({key:'exams'}).lean())!.usedAt);
    console.log('Exam sheet on a database: fresh month, token, draft, mistakes, starting it, departments, marks and bin.');
  }finally{await mongoose.disconnect();await mongo.stop()}
}
run().catch(error=>{console.error(error);process.exit(1)});
