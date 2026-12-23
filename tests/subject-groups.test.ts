/** Group subjects: the owner's list, the names people type, and who sits what. */
import assert from 'node:assert/strict';
import {DEFAULT_SUBJECT_PLAN as plan,groupMatters,groupSubjectIds,planSubjects,readPlan,rememberChoice,subjectKey,unlistedSubjects} from '../src/lib/exams/subject-groups';
import {applicableSubjects,choicesOf} from '../src/lib/exams/subject-selection';

// One subject, however it is written: papers, spacing, English, either form of য়.
for(const [one,two] of [['পদার্থবিজ্ঞান','Physics 1st Paper'],['পদার্থ বিজ্ঞান ২য় পত্র','physics'],['বাংলা ১ম পত্র','Bangla 2nd'],['বাংলা (২য় পত্র)','বাংলা'],
  ['ICT','তথ্য ও যোগাযোগ প্রযুক্তি'],['বাংলাদেশ ও বিশ্বপরিচয়','BGS'],['বাংলাদেশ ও বিশ্ব পরিচয়','bgs'],['ফিন্যান্স ও ব্যাংকিং','Finance & Banking'],['ইসলাম শিক্ষা','ধর্ম'],
  ['ব্যবসায় উদ্যোগ','Business Entrepreneurship'],['ব্যবসায় উদ্যোগ'.normalize('NFD'),'ব্যবসায় উদ্যোগ'],['রসায়ন','Chemistry 2nd paper'],['বিজ্ঞান','সাধারণ বিজ্ঞান'],['বাংলাদেশের ইতিহাস ও বিশ্বসভ্যতা','ইতিহাস']])
  assert.equal(subjectKey(one),subjectKey(two),`${one} = ${two}`);
// Close names that are NOT one subject.
for(const [one,two] of [['গণিত','উচ্চতর গণিত'],['বিজ্ঞান','পদার্থবিজ্ঞান'],['ইতিহাস','ইসলামের ইতিহাস'],['ধর্ম','ইসলামের ইতিহাস'],['বাংলা','বাংলাদেশ ও বিশ্বপরিচয়'],['ব্যবসায় উদ্যোগ','ব্যবসায় সংগঠন ও ব্যবস্থাপনা']])
  assert.notEqual(subjectKey(one),subjectKey(two),`${one} is not ${two}`);
const keys=planSubjects(plan).map(subjectKey);
assert.equal(new Set(keys).size,keys.length);
assert.equal(keys.length,18,'general science is in two groups and is listed once');

const names=['বাংলা ১ম পত্র','পদার্থবিজ্ঞান','উচ্চতর গণিত','হিসাববিজ্ঞান','ইতিহাস','সাধারণ বিজ্ঞান','কৃষিশিক্ষা'];
const exam=names.map((name,index)=>({id:`s${index}`,name}));
const of=(person:Parameters<typeof groupSubjectIds>[1])=>groupSubjectIds(plan,person,exam)?.map(id=>names[Number(id.slice(1))]);
assert.deepEqual(of({group:'science'}),['বাংলা ১ম পত্র','পদার্থবিজ্ঞান','উচ্চতর গণিত','কৃষিশিক্ষা']);
assert.deepEqual(of({group:'commerce'}),['বাংলা ১ম পত্র','হিসাববিজ্ঞান','সাধারণ বিজ্ঞান','কৃষিশিক্ষা']);
assert.deepEqual(of({group:'arts'}),['বাংলা ১ম পত্র','ইতিহাস','সাধারণ বিজ্ঞান','কৃষিশিক্ষা'],'a subject outside the list stays for everybody');
assert.deepEqual(of({group:'science',subjectsOff:['Higher Math','কৃষিশিক্ষা'],subjectsOn:['ইতিহাস']}),['বাংলা ১ম পত্র','পদার্থবিজ্ঞান','ইতিহাস'],'the 4th subject is removed once');
assert.equal(of({group:''}),undefined);
assert.equal(of(null),undefined,'no group: the old rule decides');
assert.deepEqual(unlistedSubjects(plan,names),['কৃষিশিক্ষা']);
assert.equal(groupMatters(plan,['বাংলা','গণিত']),false,'an exam everybody sits needs nobody\'s group');
assert.equal(groupMatters(plan,names),true);

// A hand choice is remembered as the difference from the group, and only for subjects that were on the screen.
assert.deepEqual(rememberChoice(plan,{group:'science',subjectsOff:['জীববিজ্ঞান'],subjectsOn:[]},[{name:'পদার্থবিজ্ঞান',taken:true},{name:'উচ্চতর গণিত',taken:false},{name:'ভূগোল',taken:true},{name:'ইতিহাস',taken:false}]),
  {subjectsOff:['জীববিজ্ঞান','উচ্চতর গণিত'],subjectsOn:['ভূগোল']});
assert.deepEqual(rememberChoice(plan,{group:'science',subjectsOff:['উচ্চতর গণিত']},[{name:'Higher Math 1st paper',taken:true},{name:'Higher Math 2nd paper',taken:false}]),{subjectsOff:[],subjectsOn:[]},'taking one paper is taking the subject');

// Hand choice > group > saved marks and defaults.
const ids=exam.map(subject=>subject.id),group=groupSubjectIds(plan,{group:'science'},exam);
assert.deepEqual(applicableSubjects(exam,'x',[],[],[],group),['s0','s1','s2','s6']);
assert.deepEqual(applicableSubjects(exam,'x',[{student:'x',subjects:['s3']}],[],[],group),['s3'],'a hand choice always wins');
assert.deepEqual(applicableSubjects(exam,'x',[{student:'x',subjects:['s1'],offered:['s0','s1','s3']}],[],[],group),['s1','s2','s6'],'a subject added later is decided by the group');
assert.deepEqual(applicableSubjects(exam,'x',[{student:'x',subjects:['s1'],offered:ids}],[],[],group),['s1']);
assert.deepEqual(applicableSubjects(exam,'x',[{student:'x',subjects:['gone']}],[],[],group),['s0','s1','s2','s6'],'a choice of removed subjects is no choice');
assert.deepEqual(applicableSubjects(exam,'x',[],[],['s3'],group),['s0','s1','s2','s3','s6'],'a saved mark is never dropped by a group');
assert.deepEqual(applicableSubjects(exam,'x',[],['ইতিহাস'],[],group),['s0','s1','s2','s6'],'the group replaces the old saved subjects');
assert.deepEqual(applicableSubjects([exam[3]],'x',[],[],[],[]),[],'nothing to sit');
assert.deepEqual(choicesOf({subjectSelections:[{student:1,subjects:[2]}]}),[{student:'1',subjects:['2'],offered:[]}]);

assert.deepEqual(readPlan({common:'বাংলা\nBangla\n গণিত ',science:'Physics',commerce:'Accounting',arts:'History'})?.common,['বাংলা','গণিত']);
assert.equal(readPlan({common:'বাংলা',science:'',commerce:'a',arts:'b'}),null,'an empty part would leave a whole group without subjects');
assert.equal(readPlan({common:'x'.repeat(101),science:'a',commerce:'a',arts:'b'}),null);
console.log('Subject groups: names, groups, 4th subject, hand choice first, and the editable list passed.');
