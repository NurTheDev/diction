import {getTranslations} from 'next-intl/server';
import {Link} from '@/i18n/navigation';
import {getAdmin} from '@/lib/admin/guard';
import {redirect} from 'next/navigation';
import {dashboardDigits} from '@/lib/admin/digits';
import {formatDate,formatNumber,formatTime} from '@/lib/admin/format';
import {jobRows,phoneReach} from '@/lib/admin/job-runs';
import {needsHelp} from '@/lib/admin/job-health';
import {CenterSettings} from '@/models/CenterRecords';
import {previewExamClassFix} from '@/lib/leads/exam-class-fix';
import {ExamClassFix} from '@/components/admin/exams/exam-class-fix';
import {CenterDatabaseUsage} from '@/components/admin/data/center-database-usage';
import {CloudBackup} from '@/components/admin/data/cloud-backup';
export const dynamic='force-dynamic';
export default async function BackupPage({params}:{params:Promise<{locale:string}>}){
  const {locale}=await params;
  const admin=await getAdmin();
  /* The narrowest door in the building: the whole database leaves through it, so only the owner's own
     role stands here. Everybody else is sent back to the Overview, exactly as the roles page does. */
  if(admin?.role!=='superadmin')redirect(`/${locale}/admin`);
  const t=await getTranslations('center');
  const digits=await dashboardDigits(admin.id);
  const settings=await CenterSettings.findOne({key:'main'}).select('lastBackupAt').lean<{lastBackupAt?:Date}|null>();
  const [wrongClasses,jobs,phones,auto]=await Promise.all([previewExamClassFix(),jobRows(),phoneReach(),getTranslations('center.autoWork')]);
  const language=locale==='en'?'en':'bn';
  return <>
    <div className="admin-heading"><div>
      <span className="section-tag">✦ &nbsp; {t('backup.title')}</span>
      <h1>{t('backup.title')}</h1>
      <p>{t('backup.desc')}</p>
    </div></div>
    <section className="admin-panel" data-backup-page>
      <div className="admin-panel-body">
        <p data-backup-last>{settings?.lastBackupAt
          ?t('backup.last',{date:formatDate(settings.lastBackupAt,digits,locale==='en'?'en':'bn')})
          :t('backup.lastNever')}</p>
        <div className="report-toolbar">
          <Link className="button button-navy" data-backup-json href="/admin/backup/export?format=json">{t('backup.json')}</Link>
          <Link className="button button-navy" data-backup-xlsx href="/admin/backup/export?format=xlsx">{t('backup.xlsx')}</Link>
        </div>
        <p className="admin-help">{t('backup.help')}</p>
      </div>
    </section>
    <CloudBackup digits={digits} language={language}/>
    <section className="admin-panel" id="automatic" data-auto-work>
      <div className="admin-panel-body">
        <h2>{auto('title')}</h2><p className="admin-help">{auto('desc')}</p>
        <div className="admin-table-wrap"><table className="admin-table admin-responsive-table">
          <thead><tr><th>{auto('job')}</th><th>{auto('state')}</th><th>{auto('last')}</th><th>{auto('problem')}</th></tr></thead>
          <tbody>{jobs.map(row=><tr key={row.job} data-auto-job={row.job} data-state={row.state}>
            <td data-label={auto('job')}><strong>{auto(`jobs.${row.job}`)}</strong></td>
            <td data-label={auto('state')}><span className={`admin-badge ${needsHelp(row.state)?'rejected':row.state==='ok'?'approved':'pending'}`}>{auto(`states.${row.state}`)}</span></td>
            <td data-label={auto('last')}>{row.at?`${formatDate(row.at,digits,language)} · ${formatTime(row.at,digits,language)}`:'—'}</td>
            <td data-label={auto('problem')}>{row.failed.length?row.failed.map(step=>{const key=`steps.${step.replaceAll('.','_')}`;return auto(auto.has(key)?key:'steps.other')}).join(', '):auto('none')}</td>
          </tr>)}</tbody>
        </table></div>
      </div>
    </section>
    <section className="admin-panel" data-phone-reach>
      <div className="admin-panel-body">
        <h2>{auto('phones')}</h2><p className={phones.configured?'admin-help':'notice-box'}>{auto(phones.configured?'phonesOn':'phonesOff')}</p>
        <div className="admin-table-wrap"><table className="admin-table admin-responsive-table">
          <thead><tr><th>{auto('people')}</th><th>{auto('reach')}</th></tr></thead>
          <tbody>{phones.rows.map(row=><tr key={row.role}><td data-label={auto('people')}>{auto(`roles.${row.role}`)}</td><td data-label={auto('reach')}>{auto('of',{on:formatNumber(row.on,digits),total:formatNumber(row.accounts,digits)})}</td></tr>)}</tbody>
        </table></div>
      </div>
    </section>
    <CenterDatabaseUsage digits={digits}/>
    <ExamClassFix groups={wrongClasses} digits={digits}/>
  </>;
}
