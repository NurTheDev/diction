/** The routine spreadsheet on a real database: a fresh tab, the address the sheet calls, a draft, and starting it. */
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import {MongoMemoryReplSet} from 'mongodb-memory-server';
import {CenterClassGroup} from '../src/models/CenterRecords';
import {MasterRoutine,TeachingAssignment} from '../src/models/Routine';
import {RoutineSheet} from '../src/models/RoutineSheet';
import {User} from '../src/models/User';
import {SAVED_SHIFT_WORDS} from '../src/lib/classes/class-shared';
import {dhakaCalendar} from '../src/lib/center/month-status';
import {masterWeek} from '../src/lib/routine/read';
import {applySheet,checkSheet,dropDraft,keepDraft,linkSheet,sheetKnows,sheetState,startSheet} from '../src/lib/routine/sheet';

const [MORNING,DAY]=SAVED_SHIFT_WORDS;
async function run():Promise<void>{
  const mongo=await MongoMemoryReplSet.create({replSet:{count:1}});
  process.env.MONGODB_URI=mongo.getUri();process.env.NEXTAUTH_SECRET='routine-sheet-test-secret-0123456789abcdef';process.env.NEXTAUTH_URL='http://localhost:3000';
  try{
    await mongoose.connect(mongo.getUri());
    const year=dhakaCalendar(new Date()).year,actor=String(new mongoose.Types.ObjectId());
    const [zahid,salma]=await Promise.all(['Zahid Mahmud','Salma Begum'].map(async(name,index)=>String((await User.create({name,passwordHash:'x',role:'teacher',email:`t${index}@example.test`}))._id)));
    const [eight,nine]=await CenterClassGroup.create([
      {name:{bn:'অষ্টম শ্রেণি',en:'Class 8'},level:'8',academicYear:year,shifts:['morning','day'],shift:MORNING,active:true,room:'1201'},
      {name:{bn:'নবম শ্রেণি',en:'Class 9'},level:'9',academicYear:year,shifts:['morning'],shift:MORNING,active:true}]);
    const id=String(eight._id),math={bn:'গণিত',en:'Mathematics'},own={bn:'কৃষি শিক্ষা',en:'Agriculture'};
    await MasterRoutine.create([
      {classGroup:id,shift:MORNING,weekday:0,periods:[{start:'09:20',end:'10:10',subject:math,teacher:zahid,room:'1201',note:'bring the book'},{start:'10:10',end:'11:00',subject:own,teacher:salma,room:'1201'}]},
      {classGroup:id,shift:MORNING,weekday:1,dayType:'exam',periods:[]},
      {classGroup:String(nine._id),shift:MORNING,weekday:0,periods:[{start:'09:20',end:'10:10',subject:math,teacher:salma,room:'7',group:'science'}]}]);

    /* ── a fresh tab ── */
    const fresh=await startSheet([]);
    const titles=fresh.grid.flat().filter(text=>/^Class \d/.test(text));
    assert.deepEqual(titles.slice().sort(),['Class 8 (Morning)','Class 8 (Noon)','Class 9 (Morning) Science']);
    assert.ok(fresh.grid.flat().includes('Math (Z.M)'));assert.ok(fresh.grid.flat().includes('Agriculture (S.B)'));
    assert.deepEqual(fresh.names.filter(row=>row[2]).map(row=>row.slice(0,2)),[['S.B','Salma Begum'],['Z.M','Zahid Mahmud']]);
    const names=[['Short','Teacher','ID'],...fresh.names];
    const unchanged=await checkSheet(fresh.grid,names);
    assert.deepEqual([unchanged.marks,unchanged.changes],[[],[]],'a fresh tab sent back changes nothing');

    /* ── the token: a wrong one opens nothing, a new one ends the old one ── */
    const first=await linkSheet(actor),token=await linkSheet(actor);
    assert.equal(await sheetKnows(first),false);assert.equal(await sheetKnows('0'.repeat(48)),false);assert.equal(await sheetKnows(token),true);
    assert.ok(!JSON.stringify(await RoutineSheet.findOne().lean()).includes(token),'only a hash is kept');
    const {POST}=await import('../src/app/api/routine-sheet/route');
    const call=async(body:unknown)=>{const answer=await POST(new Request('http://localhost:3000/api/routine-sheet',{method:'POST',body:JSON.stringify(body)}));return {status:answer.status,body:await answer.json() as Record<string,never>}};
    const ask={token,action:'check',locale:'en',grid:fresh.grid,names};
    assert.equal((await call({...ask,token:first})).status,401);
    assert.equal((await call({...ask,token:'short'})).status,400);
    assert.equal((await call({...ask,action:'apply'})).status,400,'the sheet has no way to change the routine itself');
    assert.equal((await call(ask)).status,200);
    assert.equal((await sheetState()).draft,null,'a check leaves nothing behind');

    /* ── a mistake: it arrives, it is shown, it cannot be started ── */
    const row=fresh.grid.findIndex(line=>line.includes('Math (Z.M)')),col=fresh.grid[row].indexOf('Math (Z.M)');
    const change=(...boxes:[number,number,string][])=>{const next=fresh.grid.map(line=>[...line]);for(const [r,c,text] of boxes)next[r][c]=text;return next};
    const bad=await call({...ask,action:'send',grid:change([row,col,'Math (Nobody)'])});
    assert.deepEqual([bad.status,bad.body.errors,bad.body.url],[200,1,'http://localhost:3000/en/admin/routine/sheet']);
    let state=await sheetState();
    assert.deepEqual(await applySheet({sign:state.draft!.sign,actor}),{status:'errors'});

    /* ── the real thing: another teacher, one lesson away, one new, the exam day untouched ── */
    const before=await MasterRoutine.findOne({classGroup:id,weekday:0}).lean<{periods:{_id:unknown}[]}>();
    const sent=await call({...ask,action:'send',grid:change([row,col,'Math (S.B)'],[row,col+1,''],[row,col+2,'Bangla (Z.M) 11:10 #2104'])});
    assert.equal(sent.body.errors,0);assert.equal(sent.body.clashes,2,'Salma is in Class 9 then: both boxes are marked');
    assert.equal((await masterWeek(id,MORNING,'en'))[0].periods[0].teacherName,'Zahid Mahmud','sending alone changes nothing');
    state=await sheetState();
    assert.deepEqual(state.draft!.check.changes.map(one=>[one.classId,one.weekday,one.added.length,one.removed.length]),[[id,0,2,2]]);
    assert.deepEqual(await applySheet({sign:'0'.repeat(64),actor}),{status:'changed'},'what was not on the screen is not started');
    assert.deepEqual(await applySheet({sign:state.draft!.sign,actor}),{status:'ok',days:1});
    const week=await masterWeek(id,MORNING,'en'),sunday=week[0];
    assert.deepEqual(sunday.periods.map(one=>[one.start,one.end,one.subjectEn,one.teacherName,one.room,one.note]),[['09:20','10:10','Mathematics','Salma Begum','1201','bring the book'],['11:10','12:00','Bangla','Zahid Mahmud','2104','']]);
    assert.equal(sunday.periods[0].id,String(before!.periods[0]._id),'the same lesson with another teacher keeps its place and its note');
    assert.equal(sunday.binned,1,'the lesson that left is in the bin');assert.equal(sunday.history.at(0)?.code??sunday.history.at(-1)?.code,'weekSheet');
    assert.equal(week[1].dayType,'exam');
    assert.equal(await MasterRoutine.countDocuments(),3,'only the day that differs was written');
    assert.ok(await TeachingAssignment.exists({classGroup:id,teacher:zahid,'subject.bn':'বাংলা'}));
    state=await sheetState();
    assert.equal(state.draft,null);assert.ok(state.usedAt);
    assert.deepEqual(await applySheet({sign:'',actor}),{status:'none'});
    assert.deepEqual((await checkSheet((await startSheet(names)).grid,names)).changes,[],'the next fresh tab is the routine that was started');

    /* ── a short name the office chose stays; throwing a draft away ── */
    const mine=names.map(line=>line[1]==='Zahid Mahmud'?['ZMD',...line.slice(1)]:line);
    assert.ok((await startSheet(mine)).grid.flat().some(text=>text.includes('(ZMD)')));
    await keepDraft(fresh.grid,names);assert.ok((await sheetState()).draft);await dropDraft(actor);assert.equal((await sheetState()).draft,null);

    /* ── a class with a Day shift but no week yet can be filled ── */
    const day=fresh.grid.findIndex(line=>line.includes('Class 8 (Noon)')),fill=fresh.grid.map(line=>[...line]);
    fill[day+4][1]='Math (Z.M)';fill[day][0]='Class-8 (Day) (Room-2105)'; // the heading as the old sheets wrote it
    assert.deepEqual((await checkSheet(fill,names)).changes.filter(one=>one.shift===DAY).map(one=>[one.weekday,one.type,one.added.length]),[[0,'class',1]]);
    console.log('Routine sheet on a database: fresh tab, token, draft, mistakes, starting it, history and bin.');
  }finally{await mongoose.disconnect();await mongo.stop()}
}
run().catch(error=>{console.error(error);process.exit(1)});
