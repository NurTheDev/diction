import assert from 'node:assert/strict';
import {FRIDAY,JOINT,SATURDAY,activeTracks,classDays,dayTypesOf,defaultPlan,fitPlan,slotsFrom,weekCount,withTeachers,type ClassPlan} from '../src/lib/routine/centre-plan';
import {solveCentre,type SolveClass,type Taken} from '../src/lib/routine/centre-solver';
import {clashesFor,scanSlots} from '../src/lib/routine/conflicts';
import {overlaps} from '../src/lib/routine/time';

const SHIFTS=['সকাল','দুপুর','সন্ধ্যা'],[MORNING,DAY,EVENING]=SHIFTS;
const name=(key:string)=>({bn:key,en:key});
const plan=(grade:number,extra:Partial<Parameters<typeof defaultPlan>[0]>={})=>defaultPlan({grade,shifts:grade>=11?[SHIFTS[0]]:SHIFTS,split:grade>=9,usual:[],...extra},name);

/* ── the sheet's structure ─────────────────────────────────────────────────────────────────────── */
assert.deepEqual(slotsFrom('09:20',50,3),[{start:'09:20',end:'10:10'},{start:'10:10',end:'11:00'},{start:'11:00',end:'11:50'}],'three periods of fifty minutes, no break');
for(const grade of [4,5,6,7,8,9,10])for(const track of activeTracks(plan(grade))){
  const count=weekCount(plan(grade),track);
  assert.equal(count.asked,count.cells,`class ${grade} ${track.shift} ${track.group}: the week is exactly full`);
  assert.ok(!classDays(plan(grade),track).includes(track.exam),'nobody has a class on the exam day');
}
const four=plan(4),eight=plan(8);
assert.deepEqual(four.joint.filter(row=>row.on).map(row=>row.weekday),[SATURDAY],'Class 4 sits together on Saturday');
assert.deepEqual(eight.joint.filter(row=>row.on).map(row=>row.weekday),[SATURDAY,FRIDAY],'Class 8 also on Friday');
assert.equal(plan(11).perDay,2);assert.equal(plan(11).minutes,60);
assert.deepEqual(plan(9,{departments:(shift,group)=>group==='science'&&shift===MORNING}).tracks.filter(track=>track.on).map(track=>track.shift+track.group),[`${MORNING}science`],'a department nobody is in stays off');

/* ── one teacher chosen once ───────────────────────────────────────────────────────────────────── */
const known=withTeachers(four,[{bn:'math',teacher:'a'},{bn:'math',teacher:'b',shift:DAY}]).subjects.find(row=>row.bn==='math')!.teachers;
assert.deepEqual(known,{[MORNING]:'a',[DAY]:'b',[EVENING]:'a',[JOINT]:'a'});
const grown=fitPlan({...four,tracks:four.tracks.filter(track=>track.shift!==EVENING).map(track=>({...track,room:'2104'}))},four);
assert.deepEqual(grown.tracks.map(track=>track.room),['2104','2104',''],'a new shift gets a row, the others keep what was typed');

/* ── the whole centre ──────────────────────────────────────────────────────────────────────────── */
const PER:Record<string,number>={math:7,english:6,bangla:4,science:4};
const staffed=(grade:number,own:ClassPlan):ClassPlan=>({...own,subjects:own.subjects.map((row,index)=>({...row,
  teachers:Object.fromEntries([...SHIFTS,JOINT].map((shift,at)=>[shift,`${row.bn}${(grade+at+index)%(PER[row.bn]||3)}`]))}))});
const classes:SolveClass[]=[4,5,6,7,8,9,10,11,12].map(grade=>({id:`c${grade}`,name:`Class ${grade}`,plan:staffed(grade,plan(grade))}));
const away:Taken[]=[{weekday:1,start:'00:00',end:'23:59',teacher:'math1',away:true}];
const teachers=Object.entries(PER).flatMap(([subject,count])=>Array.from({length:count},(_,at)=>({id:`${subject}${at}`,subjects:[subject]})));
const started=Date.now(),week=solveCentre({classes,taken:away,teachers,seed:1}),took=Date.now()-started;
const asked=classes.reduce((sum,{plan:own})=>sum+activeTracks(own).reduce((all,track)=>all+weekCount(own,track).asked,0)
  +own.joint.filter(row=>row.on).reduce((all,row)=>all+own.subjects.filter(item=>item.group===row.group).reduce((n,item)=>n+(row.weekday===SATURDAY?item.sat:item.fri),0),0),0);
assert.equal(week.lessons.length,asked,'every period that was asked for is in the week');
const slots=week.lessons.map((lesson,index)=>({...lesson,periodId:String(index),subject:lesson.subjectBn,room:''}));
assert.deepEqual(scanSlots(slots),[],'no teacher is in two classes at once');
assert.ok(week.lessons.every(lesson=>lesson.teacher!=='math1'||lesson.weekday!==1),'nobody is booked when they cannot come');
assert.ok(week.unplaced.length<=asked*.02,`almost every period has its teacher (${week.unplaced.length} of ${asked} without, ${took} ms)`);
let twice=0;
for(const {id,plan:own} of classes)for(const track of activeTracks(own))for(const day of classDays(own,track)){
  const rows=week.lessons.filter(lesson=>lesson.classId===id&&lesson.shifts.length===1&&lesson.shifts[0]===track.shift&&lesson.group===track.group&&lesson.weekday===day);
  twice+=rows.length-new Set(rows.map(row=>row.subjectBn)).size;
  if(own.perDay*classDays(own,track).length===weekCount(own,track).asked)assert.equal(rows.length,own.perDay,'no day of a full week has a hole');
}
assert.ok(twice<=6,`a subject comes once a day (${twice} exceptions)`);
const together=week.lessons.filter(lesson=>lesson.classId==='c4'&&lesson.weekday===SATURDAY);
assert.deepEqual(together.map(lesson=>lesson.shifts.length),[3,3,3]);assert.equal(together[0].start,'09:30');
assert.deepEqual(solveCentre({classes:classes.slice(0,2),taken:[],teachers,seed:4}).lessons,solveCentre({classes:classes.slice(0,2),taken:[],teachers,seed:4}).lessons,'the same number is the same week');

/* ── more work than a teacher has hours ────────────────────────────────────────────────────────── */
const one=(id:string,room=''):SolveClass=>({id,name:id,plan:{...four,tracks:[{...four.tracks[0],room}],joint:[],subjects:[{group:'',bn:'math',en:'',perWeek:3,sat:0,fri:0,teachers:{[MORNING]:'math0'}}],perDay:1}});
const days=classDays(one('x').plan,one('x').plan.tracks[0]).length;
assert.equal(days,5,'Saturday is an ordinary day when it is not shared');
const tight=solveCentre({classes:[one('x','1201'),one('y','1201')],taken:[],teachers,seed:0});
assert.equal(tight.unplaced.length,1,'six periods, five mornings');
assert.equal(tight.lessons[tight.unplaced[0].at].teacher,'','the period stays, without a name');
assert.ok(tight.unplaced[0].free.length&&!tight.unplaced[0].free.includes('math0'),'and says who is free then');
assert.equal(tight.rooms.length>0,true,'one room for two classes is said');
assert.equal(solveCentre({classes:[{...one('z'),plan:{...one('z').plan,subjects:[{...one('z').plan.subjects[0],perWeek:7}]}}],taken:[],teachers}).over[0].count,2);

/* ── what each weekday is ──────────────────────────────────────────────────────────────────────── */
assert.deepEqual(dayTypesOf(four,MORNING,new Set([1,2,3,4,6])),['exam','class','class','class','class','off','class']);

/* ── one sitting in three shifts is one lesson ─────────────────────────────────────────────────── */
const sitting={classId:'k',weekday:6,start:'09:30',end:'10:20',teacher:'t',subject:'math',room:'1'};
assert.deepEqual(scanSlots([{...sitting,periodId:'1'},{...sitting,periodId:'2'}]),[]);
assert.equal(clashesFor({...sitting,periodId:'1'},[{...sitting,periodId:'2',classId:'m'}]).length,2,'two classes are still a clash');
assert.equal(clashesFor({...sitting,periodId:'1'},[{...sitting,periodId:'2',subject:'english'}]).length,2,'and so are two subjects');
assert.ok(overlaps('09:30','10:20','10:00','10:50'));
console.log(`Whole-centre routine: ${asked} periods, ${week.unplaced.length} without a teacher, ${twice} doubled, ${took} ms.`);
