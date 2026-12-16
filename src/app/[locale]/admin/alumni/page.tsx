import { getTranslations } from 'next-intl/server';
import { Link } from '@/i18n/navigation';
import { requireAdminPage } from '@/lib/admin/guard';
import { connectDB } from '@/lib/db';
import { safeImage } from '@/lib/safe-image';
import { idSchema } from '@/schemas/admin';
import { Alumni } from '@/models/Alumni';
import { RowControls } from '@/components/admin/row-controls';
import { AlumniForm, type AlumniValue } from '@/components/alumni/alumni-form';

export const dynamic = 'force-dynamic';

type Row = { _id: unknown; name: string; batchYear: number; nowAt?: string; quote?: string; photoUrl?: string; consent?: boolean; published?: boolean; order?: number };
const toValue = (r: Row): AlumniValue => ({ id: String(r._id), name: r.name, batchYear: r.batchYear, nowAt: r.nowAt || '', quote: r.quote || '', photoUrl: r.photoUrl || '', consent: !!r.consent, published: !!r.published, order: r.order || 0 });

/** #34 · The alumni wall, managed like the faculty list: add, edit, publish (with consent), delete to the bin. */
export default async function AlumniAdmin({ searchParams }: { searchParams: Promise<{ edit?: string; new?: string }> }) {
  await requireAdminPage();
  const q = await searchParams;
  const t = await getTranslations('alumni');
  await connectDB();
  const id = idSchema.safeParse(q.edit);
  const editing = id.success ? await Alumni.findById(id.data).lean<Row | null>() : null;
  const formOpen = q.new === '1' || !!editing;
  const rows = formOpen ? [] : await Alumni.find({}).sort({ batchYear: -1, order: 1, _id: 1 }).limit(300).lean<Row[]>();
  return <>
    <div className="admin-heading">
      <div><h1>{formOpen ? t(editing ? 'editTitle' : 'newTitle') : t('adminTitle')}</h1><p>{t('adminDesc')}</p></div>
      <div className="list-row-actions">
        {formOpen ? <Link className="admin-mini-button" href="/admin/alumni">{t('back')}</Link> : <>
          <Link className="admin-mini-button" href="/alumni">{t('viewPublic')}</Link>
          <Link className="button button-navy" href="/admin/alumni?new=1">{t('add')}</Link>
        </>}
      </div>
    </div>
    {formOpen ? <section className="admin-panel"><div className="admin-panel-body"><AlumniForm value={editing ? toValue(editing) : undefined} /></div></section>
      : <section className="admin-panel">{rows.length ? <div className="admin-table-wrap"><table className="admin-table admin-responsive-table" data-alumni-admin>
        <thead><tr><th>{t('name')}</th><th>{t('batchYear')}</th><th>{t('status')}</th><th>{t('action')}</th></tr></thead>
        <tbody>{rows.map((r) => <tr key={String(r._id)}>
          <td data-label={t('name')}><div className="content-table-title">{safeImage(r.photoUrl || '') && <img src={safeImage(r.photoUrl || '')} alt="" />}<strong>{r.name}</strong>{r.nowAt && <small> · {r.nowAt}</small>}</div></td>
          <td data-label={t('batchYear')}>{r.batchYear}</td>
          <td data-label={t('status')}><span className={`admin-badge ${r.published ? 'enabled' : 'disabled'}`}>{t(r.published ? 'isPublished' : r.consent ? 'isHidden' : 'noConsent')}</span></td>
          <td data-label={t('action')}><div className="admin-bin-actions"><Link className="admin-mini-button" href={`/admin/alumni?edit=${String(r._id)}`}>{t('edit')}</Link><RowControls kind="alumni" id={String(r._id)} name={r.name} canDelete canArchive={false} /></div></td>
        </tr>)}</tbody>
      </table></div> : <div className="admin-empty"><p>{t('emptyAdmin')}</p><Link className="button button-navy" href="/admin/alumni?new=1">{t('add')}</Link></div>}</section>}
  </>;
}
