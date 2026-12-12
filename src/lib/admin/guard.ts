import {redirect} from 'next/navigation';
import {getLocale} from 'next-intl/server';
import {getCurrentUser} from '@/lib/current-user';
import {CenterSettings} from '@/models/CenterRecords';
import {featureAccess,type IndividualFeature} from '@/lib/admin/individual-permissions';

/** A managed role can be switched off as a whole (R1 §E6 third wave): nobody holding it keeps admin access. */
async function roleDisabled(role:string):Promise<boolean>{try{const settings=await CenterSettings.findOne({}).select('disabledRoles').lean() as {disabledRoles?:string[]}|null;return !!settings&&(settings.disabledRoles||[]).includes(role)}catch{return false}}
/** Always check the live role and session version rather than trusting the JWT alone. */
export async function getAdmin(){const user=await getCurrentUser();if(!user||user.mustChangePassword||(user.role!=='admin'&&user.role!=='superadmin'))return null;return (await roleDisabled(user.role))?null:user;}
export async function requireAdmin(){const admin=await getAdmin();if(!admin)throw new Error('UNAUTHORIZED');return admin;}

/**
 * The same gate, for a SCREEN rather than an action (group 1 · Students).
 *
 * The middleware lets every managed role into `/admin` and leaves the refusal to the page, so a staff
 * account that reaches an administrator's screen has to be sent somewhere: `requireAdmin` throws, and a
 * throw renders the admin error boundary — "data could not be loaded, check the database connection and
 * permissions" — which blames the database for a role. A page can redirect; an action cannot, which is
 * why both exist. The locale is read the way the actions read it, with Bangla as the fallback.
 */
export async function requireAdminPage(){
  const admin=await getAdmin();
  if(admin)return admin;
  let locale='bn';
  try{locale=await getLocale()}catch{/* outside a request the fallback is the default locale */}
  redirect(`/${locale}/admin`);
}

/** Restricted roles are distinct from full admins, so legacy guards remain fail-closed. */
export type StaffPermission='content'|'exams';
export async function getStaff(){const user=await getCurrentUser();if(!user||user.mustChangePassword||!['superadmin','admin','staff','content_editor','exam_manager'].includes(user.role))return null;return (await roleDisabled(user.role))?null:user}
/** Archive/hide is the staff floor (owner decision 2026-11-12): staff, admin and super admin. Delete stays behind requireAdmin. */
export async function getArchiver(){const user=await getCurrentUser();if(!user||user.mustChangePassword||!['superadmin','admin','staff'].includes(user.role))return null;return (await roleDisabled(user.role))?null:user}
export async function requireArchiver(){const archiver=await getArchiver();if(!archiver)throw new Error('UNAUTHORIZED');return archiver}
export async function getStaffPermission(permission:StaffPermission, mode:'read'|'write'='write'){const user=await getStaff();if(!user)return null;return featureAccess(user.role,user.featurePermissions,permission,mode)?user:null}
/**
 * List access, one step below authoring: `staff` may open the list to archive or hide a record and
 * to restore it from the Recycle Bin, but never to create, edit or delete. Authoring keeps using
 * getStaffPermission(), so no write action was widened by giving staff a view.
 */
export async function getFeaturePermission(feature:IndividualFeature,mode:'read'|'write'='read'){
  const user=await getStaff();
  return user&&featureAccess(user.role,user.featurePermissions,feature,mode)?user:null;
}
export async function requireFeaturePermission(feature:IndividualFeature,mode:'read'|'write'='write'){
  const user=await getFeaturePermission(feature,mode);
  if(!user)throw new Error('UNAUTHORIZED');
  return user;
}
export async function requireFeaturePage(feature:IndividualFeature,mode:'read'|'write'='read'){
  return orOverview(await getFeaturePermission(feature,mode));
}
export async function getListAccess(permission:StaffPermission){return getStaffPermission(permission,'read')}
export async function requireListAccess(permission:StaffPermission){const user=await getListAccess(permission);if(!user)throw new Error('UNAUTHORIZED');return user}
export async function requireStaffPermission(permission:StaffPermission){const user=await getStaffPermission(permission);if(!user)throw new Error('UNAUTHORIZED');return user}

/** The page forms of the gates below: a role that may not open a screen is sent to the Overview (which
 *  routes every role to a screen it may open) instead of the error boundary that blames the database. */
async function orOverview<T>(user:T|null):Promise<T>{
  if(user)return user;
  let locale='bn';
  try{locale=await getLocale()}catch{/* outside a request the fallback is the default locale */}
  redirect(`/${locale}/admin`);
}
export async function requireArchiverPage(){return orOverview(await getArchiver())}
export async function requireListAccessPage(permission:StaffPermission){return orOverview(await getListAccess(permission))}
export async function requireStaffPermissionPage(permission:StaffPermission){return orOverview(await getStaffPermission(permission,'read'))}
