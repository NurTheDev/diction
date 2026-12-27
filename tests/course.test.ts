import assert from 'node:assert/strict';
import {courseSchema} from '../src/schemas/course';
import {
  COURSE_CUSTOM_SUBJECT_SENTINEL,
  courseSubjectSlug,
  formatCourseGrade,
  formatCourseSubject,
  courseBatchOptions,
} from '../src/lib/content/course-catalog';
const base={slug:'class-eight-math',grade:'8',subject:'math',titleBn:'অষ্টম শ্রেণির গণিত',titleEn:'Class eight mathematics',descriptionBn:'গণিত অনুশীলন',descriptionEn:'Mathematics practice',scheduleBn:'',scheduleEn:'',feeBn:'',feeEn:'',order:0,published:true};
assert.equal(courseSchema.safeParse(base).success,true);
assert.equal(courseSchema.safeParse({...base,grade:'13'}).success,false);
assert.equal(courseSchema.safeParse({...base,subject:'unknown'}).success,false);
assert.equal(courseSchema.safeParse({...base,scheduleBn:'সোমবার'}).success,false);
assert.equal(courseSchema.safeParse({...base,scheduleBn:'সোমবার',scheduleEn:'Monday'}).success,true);
// Expanded grades & special batches
for (const g of ['1','2','3','old-10','ssc-model-test','old-hsc','hsc-model-test']) {
  assert.equal(courseSchema.safeParse({...base,grade:g}).success,true,`grade ${g} should be accepted`);
}
// Expanded built-in subjects
for (const s of ['higher_math','physics','chemistry','biology','ict','accounting','bgs','all_subjects']) {
  assert.equal(courseSchema.safeParse({...base,subject:s}).success,true,`subject ${s} should be accepted`);
}
// Custom subject creation
assert.equal(courseSchema.safeParse({...base,subject:COURSE_CUSTOM_SUBJECT_SENTINEL}).success,false,'custom subject requires both names');
assert.equal(courseSchema.safeParse({...base,subject:COURSE_CUSTOM_SUBJECT_SENTINEL,customSubjectBn:'পরিসংখ্যান',customSubjectEn:''}).success,false,'custom subject requires English name');
assert.equal(courseSchema.safeParse({...base,subject:COURSE_CUSTOM_SUBJECT_SENTINEL,customSubjectBn:'পরিসংখ্যান',customSubjectEn:'Statistics'}).success,true,'custom subject accepted with both names');
assert.equal(courseSchema.safeParse({...base,subject:'custom-statistics',customSubjectBn:'পরিসংখ্যান',customSubjectEn:'Statistics'}).success,true,'saved custom subject key accepted');
assert.equal(courseSubjectSlug('Statistics'),'custom-statistics');
assert.equal(courseSubjectSlug('Basic Computer & Coding!'),'custom-basic-computer-coding');
assert.deepEqual([courseBatchOptions(),courseBatchOptions(['9','old-10'])],[['ssc-model-test','hsc-model-test'],['old-10','ssc-model-test','hsc-model-test']],'Old 10 is Class 10, offered only while a course uses it');
// Formatting helpers
const mockT=(k:string)=>({
  'gradeLabels.old10':'Old 10',
  'gradeLabels.sscModelTest':'SSC Model Test',
  'subjectLabels.physics':'Physics',
}[k]??k);
assert.equal(formatCourseGrade('old-10','en','Class',mockT),'Old 10');
assert.equal(formatCourseGrade('ssc-model-test','en','Class',mockT),'SSC Model Test');
assert.equal(formatCourseGrade('9','en','Class',mockT),'Class 9');
assert.equal(formatCourseSubject('physics',null,'en',mockT),'Physics');
assert.equal(formatCourseSubject('custom-statistics',{bn:'পরিসংখ্যান',en:'Statistics'},'bn',mockT),'পরিসংখ্যান');
assert.equal(formatCourseSubject('custom-statistics',{bn:'পরিসংখ্যান',en:'Statistics'},'en',mockT),'Statistics');
console.log('Course validation tests passed.');
