/** Explicit per-person exceptions to the existing role defaults.
 * Missing settings inherit the role; a grant never turns a teacher's class-scoped marks into
 * global exam access. Admin/superadmin powers are deliberately NOT managed by this panel. */
export const individualFeatures = ['content','exams'] as const;
export type IndividualFeature = typeof individualFeatures[number];
export type PermissionMode = 'inherit'|'none'|'read'|'write';
export type PermissionOverrides = Partial<Record<IndividualFeature, PermissionMode>>;
export type ManagedPermissionRole = 'teacher'|'staff'|'content_editor'|'exam_manager';

export function baseFeatureAccess(role: string, feature: IndividualFeature): 'none'|'read'|'write' {
  if (role === 'admin' || role === 'superadmin') return 'write';
  if (role === 'teacher') return feature === 'exams' ? 'write' : 'none'; // only their own classes
  if (role === 'staff') return 'read';
  if (role === 'content_editor') return feature === 'content' ? 'write' : 'none';
  if (role === 'exam_manager') return feature === 'exams' ? 'write' : 'none';
  return 'none';
}

export function canWriteScopedExam(role:string, overrides:PermissionOverrides|undefined):boolean {
  // Legacy staff could record marks and schedule a centre exam, but could not author/publish an exam.
  // Explicit read/none revokes these writes without widening unrelated test and content actions.
  if(role==='staff' && (!overrides?.exams || overrides.exams==='inherit')) return true;
  return featureAccess(role,overrides,'exams','write');
}

export function canChangeArchivedKind(role:string, overrides:PermissionOverrides|undefined, kind:string):boolean {
  const feature = ['editorial','publicSheet','heroBanner','teacher'].includes(kind) ? 'content' :
    ['practiceTest','modelTest','exam'].includes(kind) ? 'exams' : null;
  if (!feature) return true; // other kinds continue to use their existing role guards.
  // Preserve the old staff archive floor unless an admin explicitly restricts this person.
  if (role === 'staff' && (!overrides?.[feature] || overrides[feature] === 'inherit')) return true;
  return featureAccess(role,overrides,feature,'write');
}

export function featureAccess(role: string, overrides: PermissionOverrides|undefined, feature: IndividualFeature, action: 'read'|'write'): boolean {
  if (role === 'superadmin' || role === 'admin') return true;
  if (!['teacher','staff','content_editor','exam_manager'].includes(role) || (role === 'teacher' && feature !== 'exams')) return false;
  const mode = overrides?.[feature] ?? 'inherit';
  const level = mode === 'inherit' ? baseFeatureAccess(role, feature) : mode;
  return level === 'write' || (action === 'read' && level === 'read');
}
