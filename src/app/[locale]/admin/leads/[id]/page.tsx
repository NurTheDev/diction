import {notFound,redirect} from 'next/navigation';
import {getTranslations} from 'next-intl/server';
import {Link} from '@/i18n/navigation';
import {ArrowLeft} from 'lucide-react';
import {getArchiver} from '@/lib/admin/guard';
import {dashboardDigits} from '@/lib/admin/digits';
import {leadDetailByKey} from '@/lib/leads/leads';
import {detailView,statusBadge,statusLabel} from '@/lib/leads/lead-ui';
import {formatDate,formatNumber} from '@/lib/admin/format';
import {mayAdmit} from '@/lib/leads/may-admit';
import {LeadDetailInline,LeadRowControls} from '@/components/admin/leads/leads-ui';
import {visitorSmsDialogData} from '@/lib/center/sms-dialog-data';
export const dynamic='force-dynamic';

/**
 * One visitor. The drawer on the list shows the same thing; this page exists so a link can be followed —
 * from an audit row, a printed sheet or a message between two admins — and so the notes timeline has an
 * address of its own. `leadDetailByKey()` accepts the Mongo id a row carries and the readable id
 * (`V-2026-0007`) a sheet quotes, and neither one is a phone number.
 */
export default async function LeadDetailPage({params}:{params:Promise<{locale:string;id:string}>}){
  const {locale,id}=await params;
  // Sent away, not shown an error panel — the same refusal the list gives, and for the same reason.
  const user=await getArchiver();
  if(!user)redirect(`/${locale}/admin`);
  const language=locale==='bn'?'bn':'en';
  const digits=await dashboardDigits(user.id);
  const t=await getTranslations('leads');
  const found=await leadDetailByKey(String(id||'').slice(0,40));
  if(!found)notFound();
  /**
   * The visitor template catalog (R3.9), loaded only once the lead is known to exist AND only for a role
   * that may press send — the SMS route is `getAdmin()` from R2, because a send spends real money, so a
   * Staff user gets no button rather than a button that answers 403. What this page offers is the same
   * narrowed set the list's drawer offers: `visitor_thanks` first, and nothing whose chips a lead could
   * never fill.
   */
  const sms=user.role==='admin'||user.role==='superadmin'||user.role==='staff'?await visitorSmsDialogData(user.role):null;
  const detail=detailView(found,await mayAdmit(user.role));
  const row=detail.row;
  return <div className="visitor-profile-page" data-visitor-profile="">
    <header className="admin-heading visitor-profile-heading">
      <div className="visitor-profile-heading-copy">
        <span className="visitor-profile-eyebrow">{t('colVisitor')} · {row.leadId}</span>
        <h1>{row.studentName}</h1>
        <p>{formatDate(row.date,digits,language)} <span className={`admin-badge ${statusBadge(row.status)}`}>{statusLabel(t,row.status)}</span></p>
      </div>
      <div className="visitor-profile-heading-actions">
        <Link className="button button-navy" href={`/admin/leads/${row.id}/trial`} data-visitor-trial-main="">{row.trial?.open?t('row.trialProgress',{done:formatNumber(row.trial.done,digits),total:formatNumber(row.trial.total,digits)}):t(row.trial?'row.trialClosed':'row.startTrial')}</Link>
        <Link className="admin-mini-button" href="/admin/leads"><ArrowLeft size={16} aria-hidden="true"/>{t('openLeads')}</Link>
      </div>
    </header>
    <div className="visitor-profile-layout">
      <section className="admin-panel visitor-profile-record">
        <div className="admin-panel-head"><h2>{t('fields')}</h2></div>
        <div className="admin-panel-body">
          <LeadDetailInline seed={row} initial={detail} language={language} digits={digits} sms={sms} page/>
        </div>
      </section>
      <aside className="visitor-profile-aside">
        <section className="admin-panel visitor-profile-work">
          <div className="admin-panel-head"><h2>{t('colActions')}</h2></div>
          <div className="admin-panel-body"><LeadRowControls row={row} language={language} digits={digits} profile/></div>
        </section>
      </aside>
    </div>
  </div>;
}
