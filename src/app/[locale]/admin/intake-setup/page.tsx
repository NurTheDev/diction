import {getTranslations} from 'next-intl/server';
import {Link} from '@/i18n/navigation';
import {requireAdminPage} from '@/lib/admin/guard';
import {dashboardDigits} from '@/lib/admin/digits';
import {formatNumber} from '@/lib/admin/format';
import {CenterClassGroup} from '@/models/CenterRecords';
import {intakeEnabled} from '@/lib/service-status';
import { AdminSectionTabs } from "@/components/admin/section-tabs";
export const dynamic='force-dynamic';
export default async function IntakeSetup(){const admin=await requireAdminPage();const t=await getTranslations('aiSetup');const enabled=intakeEnabled();const classes=await CenterClassGroup.countDocuments({active:true});return <><AdminSectionTabs section="visitors" role={admin.role} pathname="/admin/intake-setup" /><div className="admin-heading"><div><span className="section-tag">✦ &nbsp; {t('tag')}</span><h1>{t('intakeTitle')}</h1><p>{t('intakeDescription')}</p></div></div><section className="admin-panel"><div className="admin-panel-head"><h2>{t('intakeStatus')}</h2><span className={`admin-badge ${enabled?'enabled':'pending'}`}>{enabled?t('configured'):t('notConfigured')}</span></div><div className="admin-panel-body"><p>{enabled?t('intakeOn'):t('intakeOff')}</p><p>{t('classesAvailable',{count:formatNumber(classes,await dashboardDigits(admin.id))})}</p>{enabled&&classes===0&&<p className="notice-box" role="status">{t('noSlotsWarning')}</p>}<p>{t('intakeSafety')}</p><div className="ai-chat-controls"><Link href="/admin/classes" className="button button-navy">{t('manageClasses')}</Link><Link href="/admin/admissions" className="button button-white">{t('manageAdmissions')}</Link><Link href="/admin/messages" className="button button-white">{t('manageTrialRequests')}</Link></div></div></section></>}
