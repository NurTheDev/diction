/** Person-specific feature access. Inherit preserves the existing role rules; only explicit
 * grants change them. Keep this registry in sync with the server guards for each feature. */
export const individualFeatures = [
  'blog','notice','video','gallery','otherContent','sheets','hero','faculty',
  'centerExams','examRoutine','modelTests','practice',
  'classes','schedule','students','payments','reports','teacherPay','visitors','sms',
] as const;
export type IndividualFeature = typeof individualFeatures[number];
export type PermissionMode = 'inherit'|'none'|'read'|'write';
export type PermissionOverrides = Partial<Record<IndividualFeature|'content'|'exams',PermissionMode>>;
export type ManagedPermissionRole = 'teacher'|'staff'|'content_editor'|'exam_manager';
export function editorialFeature(kind:string):IndividualFeature {
  return ({blog:'blog',notice:'notice',video:'video',gallery:'gallery',testimonial:'otherContent',topper:'otherContent',other:'otherContent'} as Record<string,IndividualFeature>)[kind]||'blog';
}
export const featureGroups = {
  people: ['classes','students','schedule'] as const,
  finance: ['payments','reports','teacherPay'] as const,
  communication: ['visitors','sms'] as const,
  content: ['blog','notice','video','gallery','otherContent','sheets','hero','faculty'] as const,
  exams: ['centerExams','examRoutine','modelTests','practice'] as const,
} as const;
/** What a teacher can be given. Each one opens in the teacher portal, never in the admin workspace. */
const teacherFeatures:readonly string[]=['centerExams','examRoutine','students','payments','visitors','sms'];
/** Visitor calls are a teacher's grant only: the front desk always has the visitors screens. */
export const featureOffered=(role:string,feature:string):boolean=>role==='teacher'?teacherFeatures.includes(feature):feature!=='visitors';
const contentFeatures:readonly string[]=featureGroups.content;
const examFeatures:readonly string[]=featureGroups.exams;
export function baseFeatureAccess(role:string,feature:IndividualFeature|'content'|'exams'):'none'|'read'|'write' {
  if(role==='admin'||role==='superadmin')return 'write';
  if(role==='teacher')return feature==='exams'||feature==='centerExams'||feature==='examRoutine'?'write':'none';
  if(role==='staff'){
    if(feature==='visitors')return 'write';
    if(feature==='sms'||feature==='classes'||feature==='students'||feature==='payments'||feature==='reports'||feature==='teacherPay')return 'none';
    if(feature==='schedule')return 'read';
    return 'read';
  }
  if(role==='content_editor')return feature==='content'||feature==='blog'||feature==='sheets'?'write':'none';
  if(role==='exam_manager')return feature==='exams'||examFeatures.includes(feature)?'write':'none';
  return 'none';
}
/** Teacher-sensitive grants are consumed only by class-scoped portal guards. Never use this
 * role/mode check alone to authorize a teacher's student, payment or SMS operation. */
export function featureAccess(role:string,overrides:PermissionOverrides|undefined,feature:IndividualFeature|'content'|'exams',action:'read'|'write'):boolean {
  if(role==='admin'||role==='superadmin')return true;
  if(!['teacher','staff','content_editor','exam_manager'].includes(role))return false;
  if(role==='teacher'&&feature!=='exams'&&!teacherFeatures.includes(feature))return false;
  const own=overrides?.[feature];
  const parent=contentFeatures.includes(feature)?overrides?.content:examFeatures.includes(feature)?overrides?.exams:undefined;
  const mode=own&&own!=='inherit'?own:parent&&parent!=='inherit'?parent:baseFeatureAccess(role,feature);
  return mode==='write'||(action==='read'&&mode==='read');
}
/** Legacy staff authored scoped marks/routines without permission to create/publish centre exams. */
export function canWriteScopedExam(role:string,overrides:PermissionOverrides|undefined,feature:'centerExams'|'examRoutine'='centerExams'):boolean {
  if(role==='staff'&&(!overrides?.[feature]||overrides[feature]==='inherit')&&(!overrides?.exams||overrides.exams==='inherit'))return true;
  return featureAccess(role,overrides,feature,'write');
}
export function canChangeArchivedKind(role:string,overrides:PermissionOverrides|undefined,kind:string,subKind?:string):boolean {
  const feature:IndividualFeature|null=({editorial:editorialFeature(subKind||'blog'),publicSheet:'sheets',heroBanner:'hero',teacher:'faculty',practiceTest:'practice',modelTest:'modelTests',exam:'centerExams',centerExam:'centerExams',classGroup:'classes',masterRoutine:'schedule',dailyRoutine:'schedule',teachingAssignment:'schedule'} as Record<string,IndividualFeature>)[kind]||null;
  if(!feature)return true; // all other kinds keep their existing archive guards.
  const parent=contentFeatures.includes(feature)?overrides?.content:examFeatures.includes(feature)?overrides?.exams:undefined;
  if(role==='staff'&&(!overrides?.[feature]||overrides[feature]==='inherit')&&(!parent||parent==='inherit'))return true;
  return featureAccess(role,overrides,feature,'write');
}
