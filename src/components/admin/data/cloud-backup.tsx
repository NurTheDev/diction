import { getTranslations } from 'next-intl/server';
import { Cloud } from 'lucide-react';
import { formatDate, formatNumber, type Digits } from '@/lib/admin/format';
import { DRIVE_FOLDER } from '@/lib/cloud/drive-script';
import { currentStore } from '@/lib/cloud/store';
import { CloudFile, CloudRun } from '@/models/CloudFile';
import { BackupNow, DriveSetup } from './cloud-backup-tools';

/** Where the automatic copies go, what is there, and the buttons. Owner only: the page itself refuses everybody else. */
export async function CloudBackup({ digits, language }: { digits: Digits; language: 'bn' | 'en' }) {
  const t = await getTranslations('center.cloud');
  const [store, runs, sums] = await Promise.all([
    currentStore(), CloudRun.find({}).sort({ startedAt: -1 }).limit(4).lean(),
    CloudFile.aggregate<{ _id: string; files: number; bytes: number; only: number }>([{ $group: { _id: '$kind', files: { $sum: 1 }, bytes: { $sum: '$bytes' }, only: { $sum: { $cond: ['$only', 1, 0] } } } }]),
  ]);
  const n = (value: number) => formatNumber(value, digits), mb = (bytes: number) => n(Math.max(0.1, Math.round(bytes / 1024 / 102.4) / 10));
  const of = (kind: string) => sums.find((sum) => sum._id === kind);
  return <section className="admin-panel" id="cloud" data-cloud-backup data-store={store || 'none'}>
    <div className="admin-panel-head"><h2><Cloud size={20} aria-hidden="true" /> {t('title')}</h2></div>
    <div className="admin-panel-body">
      <p className={store ? 'admin-help' : 'notice-box'}>{t(store ? `on.${store}` : 'off', { folder: DRIVE_FOLDER })}</p>
      {store && <>
        <ul className="cdu-counts" data-cloud-sums>
          {(['file', 'rows', 'student'] as const).map((kind) => <li key={kind}><span>{t(`kinds.${kind}`)}</span><strong>{n(of(kind)?.files || 0)}</strong></li>)}
          <li><span>{t('space')}</span><strong>{mb(sums.reduce((sum, row) => sum + row.bytes, 0))} MB</strong></li>
        </ul>
        {!!of('file')?.only && <p className="admin-help">{t('moved', { count: n(of('file')!.only) })}</p>}
        {runs.length ? <div className="admin-table-wrap"><table className="admin-table admin-responsive-table">
          <thead><tr><th>{t('copyOf')}</th><th>{t('rows')}</th><th>{t('size')}</th><th>{t('file')}</th></tr></thead>
          <tbody>{runs.map((run) => <tr key={String(run._id)} data-cloud-run>
            <td data-label={t('copyOf')}><strong>{formatDate(run.startedAt, digits, language)}</strong></td>
            <td data-label={t('rows')}>{n(run.rows)}</td><td data-label={t('size')}>{mb(run.bytes)} MB</td>
            <td data-label={t('file')}>{run.finishedAt ? <a className="admin-mini-button" href={`/${language}/admin/backup/export?run=${run._id}`} data-cloud-download>{t('download')}</a> : <span className="admin-badge pending">{t('unfinished')}</span>}</td>
          </tr>)}</tbody>
        </table></div> : <p>{t('noCopy')}</p>}
        <BackupNow />
      </>}
      <DriveSetup linked={store === 'drive'} />
      <p className="admin-help">{t('stays')}</p>
    </div>
  </section>;
}
