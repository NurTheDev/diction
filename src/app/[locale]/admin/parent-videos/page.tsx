import { getTranslations } from 'next-intl/server';
import { Link } from '@/i18n/navigation';
import { requireArchiverPage } from '@/lib/admin/guard';
import { connectDB } from '@/lib/db';
import { idSchema } from '@/schemas/admin';
import { ParentVideo } from '@/models/ParentVideo';
import { saveParentVideo, toggleParentVideo } from '@/actions/parent-videos';
import { RowControls } from '@/components/admin/row-controls';

export const dynamic = 'force-dynamic';

type Row = { _id: unknown; title: string; youtubeId: string; note?: string; order?: number; published?: boolean };

/** #52 · The parent video library: paste a YouTube link, set the order, hide or show, delete to the bin. */
export default async function ParentVideosAdmin({ searchParams }: { searchParams: Promise<{ edit?: string; saved?: string; error?: string }> }) {
  const viewer = await requireArchiverPage();
  const q = await searchParams;
  const t = await getTranslations('parentVideos');
  await connectDB();
  const id = idSchema.safeParse(q.edit);
  const editing = id.success ? await ParentVideo.findById(id.data).lean<Row | null>() : null;
  const rows = await ParentVideo.find({}).sort({ order: 1, _id: 1 }).limit(200).lean<Row[]>();
  const canDelete = viewer.role === 'admin' || viewer.role === 'superadmin';
  return <>
    <div className="admin-heading"><div><h1>{t('adminTitle')}</h1><p>{t('adminDesc')}</p></div></div>
    {q.saved && <p className="notice-box" role="status">{t('saved')}</p>}
    {q.error && <p className="notice-box notice-error" role="alert">{t('error')}</p>}
    <section className="admin-panel"><div className="admin-panel-body">
      <h2>{t(editing ? 'editTitle' : 'newTitle')}</h2>
      <form action={saveParentVideo} className="parent-video-form" data-parent-video-form key={editing ? String(editing._id) : 'new'}>
        {editing && <input type="hidden" name="id" value={String(editing._id)} />}
        <label>{t('title')}<input className="admin-input" name="title" required minLength={2} maxLength={160} defaultValue={editing?.title || ''} /></label>
        <label>{t('url')}<input className="admin-input" name="url" required maxLength={300} placeholder="https://www.youtube.com/watch?v=…" defaultValue={editing ? `https://youtu.be/${editing.youtubeId}` : ''} /></label>
        <label className="parent-video-wide">{t('note')}<input className="admin-input" name="note" maxLength={300} defaultValue={editing?.note || ''} /></label>
        <label>{t('order')}<input className="admin-input" type="number" name="order" min={0} max={10000} defaultValue={editing?.order ?? rows.length} /></label>
        <label className="parent-video-visibility"><input type="checkbox" name="published" defaultChecked={editing ? !!editing.published : true} /> {t('published')}</label>
        <div className="parent-video-actions"><button type="submit" className="button button-navy">{t('save')}</button>
          {editing && <Link className="admin-mini-button" href="/admin/parent-videos">{t('cancel')}</Link>}</div>
      </form>
    </div></section>
    <section className="admin-panel">{rows.length ? <div className="admin-table-wrap"><table className="admin-table admin-responsive-table" data-parent-videos-admin>
      <thead><tr><th>{t('order')}</th><th>{t('title')}</th><th>{t('status')}</th><th>{t('action')}</th></tr></thead>
      <tbody>{rows.map((r) => <tr key={String(r._id)}>
        <td data-label={t('order')}>{r.order ?? 0}</td>
        <td data-label={t('title')}><a className="text-link" href={`https://youtu.be/${r.youtubeId}`} target="_blank" rel="noopener noreferrer">{r.title}</a></td>
        <td data-label={t('status')}><span className={`admin-badge ${r.published ? 'enabled' : 'disabled'}`}>{t(r.published ? 'shown' : 'hidden')}</span></td>
        <td data-label={t('action')}><div className="admin-bin-actions">
          <Link className="admin-mini-button" href={`/admin/parent-videos?edit=${String(r._id)}`}>{t('edit')}</Link>
          <form action={toggleParentVideo}><input type="hidden" name="id" value={String(r._id)} /><input type="hidden" name="published" value={r.published ? '0' : '1'} /><button type="submit" className="admin-mini-button">{t(r.published ? 'hide' : 'show')}</button></form>
          <RowControls kind="parentVideo" id={String(r._id)} name={r.title} canDelete={canDelete} canArchive={false} />
        </div></td>
      </tr>)}</tbody>
    </table></div> : <p className="admin-empty">{t('emptyAdmin')}</p>}</section>
  </>;
}
