import {getTranslations} from 'next-intl/server';
import {Link} from '@/i18n/navigation';
import {requireAdminPage} from '@/lib/admin/guard';
import {dashboardDigits} from '@/lib/admin/digits';
import {formatNumber} from '@/lib/admin/format';
import {Batch} from '@/models/Academic';
import {intakeEnabled} from '@/lib/service-status';
import { AdminSectionTabs } from "@/components/admin/section-tabs";
export const dynamic='force-dynamic';
export default async function IntakeSetup(){const admin=await requireAdminPage();const t=await getTranslations('aiSetup');const enabled=intakeEnabled();const batches=await Batch.countDocuments({active:true,classGroup:{$ne:null},'trialWeekdays.0':{$exists:true}});return <><AdminSectionTabs section="intake" role={admin.role} pathname="/admin/intake-setup" /><div className="admin-heading"><div><span className="section-tag">✦ &nbsp; {t('tag')}</span><h1>{t('intakeTitle')}</h1><p>{t('intakeDescription')}</p></div></div><section className="admin-panel"><div className="admin-panel-head"><h2>{t('intakeStatus')}</h2><span className={`admin-badge ${enabled?'enabled':'pending'}`}>{enabled?t('configured'):t('notConfigured')}</span></div><div className="admin-panel-body"><p>{enabled?t('intakeOn'):t('intakeOff')}</p><p>{t('batchesAvailable',{count:formatNumber(batches,await dashboardDigits(admin.id))})}</p>{enabled&&batches===0&&<p className="notice-box" role="status">{t('noSlotsWarning')}</p>}<p>{t('intakeSafety')}</p><div className="ai-chat-controls"><Link href="/admin/batches" className="button button-navy">{t('manageBatches')}</Link><Link href="/admin/admissions" className="button button-white">{t('manageAdmissions')}</Link><Link href="/admin/messages" className="button button-white">{t('manageTrialRequests')}</Link><Link href="/admin/bookings" className="button button-white">{t('legacyBookings')}</Link></div></div></section></>}
