import mongoose from 'mongoose';
import { notFound } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import { Link } from '@/i18n/navigation';
import { requireAdminPage } from '@/lib/admin/guard';
import { formatDate } from '@/lib/admin/format';
import { dashboardDigits } from '@/lib/admin/digits';
import { publishedHistory } from '@/lib/progress/data';
import { CenterStudent } from '@/models/CenterRecords';
import { ProgressReports } from '@/components/progress/report';
export const dynamic = 'force-dynamic';
export default async function MeetingPrint({ params }:{ params: Promise<{locale: string; id: string}> }) {
  const admin = await requireAdminPage();
  const { locale, id } = await params;
  if (!mongoose.isValidObjectId(id)) notFound();
  const student = await CenterStudent.findOne({ _id: id, status: { $ne: 'removed' } })
    .select('studentId name roll admissionDate').lean<{ studentId: string; name: {bn:string;en?:string};roll?:string;admissionDate?:string } | null>();
  if (!student) notFound();
  const t = await getTranslations('progress');
  const name = (locale === 'en' ? student.name.en : student.name.bn) || student.name.bn;
  const digits = await dashboardDigits(admin.id);
  return <div className="progress-meeting-page"><header className="progress-print-actions"><Link href={`/admin/students/${id}?tab=progress`} className="admin-mini-button">{t('back')}</Link></header>
    {student.admissionDate && <p className="progress-footnote">{t('admission')}: {formatDate(student.admissionDate, digits, locale === 'en' ? 'en' : 'bn')}</p>}
    <ProgressReports reports={await publishedHistory(id)} name={`${name} · ${student.studentId} · ${student.roll || ''}`} locale={locale} digits={digits} meeting/>
  </div>;
}
