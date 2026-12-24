import { getTranslations } from 'next-intl/server';
import { Link } from '@/i18n/navigation';
import { requireFeaturePage } from '@/lib/admin/guard';
import { dashboardDigits } from '@/lib/admin/digits';
import { formatDate, formatDigits, formatNumber } from '@/lib/admin/format';
import { connectDB } from '@/lib/db';
import { AT_RISK_MIN_ABSENCES, absentStreaks } from '@/lib/attendance/dropout';
import { CenterAttendance } from '@/models/CenterAttendance';
import { CenterClassGroup, CenterStudent } from '@/models/CenterRecords';

export const dynamic = 'force-dynamic';

type Name = { bn: string; en?: string };

/** #17 · Students whose last roll calls (30 days) are all absences: call the family before they drop out. */
export default async function AtRiskStudents({ params }: { params: Promise<{ locale: string }> }) {
  const admin = await requireFeaturePage('students');
  const { locale } = await params;
  const lang = locale === 'en' ? 'en' : 'bn';
  const [t, digits] = await Promise.all([getTranslations('center.atRisk'), dashboardDigits(admin.id)]);
  await connectDB();
  const since = new Date(Date.now() - 30 * 86400000).toISOString().slice(0, 10);
  const marks = await CenterAttendance.aggregate<{ day: string; student: unknown; status: string }>([
    { $match: { day: { $gte: since } } },
    { $unwind: '$marks' },
    { $project: { _id: 0, day: 1, student: '$marks.student', status: '$marks.status' } },
  ]);
  const streaks = absentStreaks(marks.map((m) => ({ day: m.day, student: String(m.student), status: m.status })));
  const students = streaks.size
    ? await CenterStudent.find({ _id: { $in: [...streaks.keys()] }, status: 'active' }).select('studentId name classGroup guardianPhone')
      .lean<{ _id: unknown; studentId: string; name: Name; classGroup?: unknown; guardianPhone?: string }[]>()
    : [];
  const groups = students.length
    ? await CenterClassGroup.find({ _id: { $in: students.map((s) => s.classGroup) } }).select('name').lean<{ _id: unknown; name: Name }[]>()
    : [];
  const pick = (n?: Name) => (lang === 'en' && n?.en) || n?.bn || '';
  const classNames = new Map(groups.map((g) => [String(g._id), pick(g.name)]));
  const rows = students.map((s) => ({ ...s, id: String(s._id), ...streaks.get(String(s._id))! }))
    .sort((a, b) => b.absences - a.absences || a.since.localeCompare(b.since));
  return <>
    <div className="admin-heading"><div>
      <Link href="/admin/students" className="text-link">← {t('back')}</Link>
      <h1>{t('title')}</h1><p>{t('desc', { count: formatNumber(AT_RISK_MIN_ABSENCES, digits) })}</p>
    </div></div>
    <section className="admin-panel"><div className="admin-panel-body">
      {rows.length ? <div className="admin-table-wrap"><table className="admin-table admin-responsive-table" data-at-risk>
        <thead><tr><th>{t('student')}</th><th>{t('class')}</th><th>{t('absences')}</th><th>{t('since')}</th><th>{t('guardian')}</th></tr></thead>
        <tbody>{rows.map((r) => <tr key={r.id} data-at-risk-row={r.id}>
          <td data-label={t('student')}><div><Link className="text-link" href={`/admin/students/${r.id}`}>{pick(r.name)}</Link> <small>{r.studentId}</small></div></td>
          <td data-label={t('class')}>{classNames.get(String(r.classGroup)) || '—'}</td>
          <td data-label={t('absences')}><strong>{formatNumber(r.absences, digits)}</strong></td>
          <td data-label={t('since')}>{formatDate(r.since, digits, lang)}</td>
          <td data-label={t('guardian')}>{r.guardianPhone ? <a className="text-link" href={`tel:${r.guardianPhone}`}>{formatDigits(r.guardianPhone, digits)}</a> : '—'}</td>
        </tr>)}</tbody>
      </table></div> : <p className="admin-empty">{t('empty', { count: formatNumber(AT_RISK_MIN_ABSENCES, digits) })}</p>}
    </div></section>
  </>;
}
