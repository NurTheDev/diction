import mongoose from 'mongoose';
import { notFound } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import { Link } from '@/i18n/navigation';
import { requireAdminPage } from '@/lib/admin/guard';
import { formatDate } from '@/lib/admin/format';
import { dashboardDigits } from '@/lib/admin/digits';
import { publishedHistory, sharedMeetings } from '@/lib/progress/data';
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
  const [reports,meetings]=await Promise.all([publishedHistory(id),sharedMeetings(id)]);
  const current=reports.find(report=>report.published)?.month;
  const relevant=meetings.filter(meeting=>meeting.month===current);
  return <div className="progress-meeting-page"><header className="progress-print-actions"><Link href={`/admin/students/${id}?tab=progress`} className="admin-mini-button">{t('back')}</Link></header>
    {student.admissionDate && <p className="progress-footnote">{t('admission')}: {formatDate(student.admissionDate, digits, locale === 'en' ? 'en' : 'bn')}</p>}
    <ProgressReports reports={reports} name={`${name} · ${student.studentId} · ${student.roll || ''}`} locale={locale} digits={digits} meeting/>
    {relevant.length>0 && <div className="progress-print progress-meetings"><h2>{t('meetingSummary')}</h2>{relevant.map(item=><section key={item.id} className="progress-meeting"><h3>{formatDate(item.day,digits,locale==='en'?'en':'bn')}</h3>
      {(['studentAction','teacherAction','guardianAction'] as const).filter(key=>item[key]).map(key=><p key={key}><strong>{t(`meeting${key[0].toUpperCase()}${key.slice(1)}` as 'meetingStudentAction'|'meetingTeacherAction'|'meetingGuardianAction')}:</strong> {item[key]}</p>)}
      {item.nextReview && <p><strong>{t('meetingNextReview')}:</strong> {formatDate(item.nextReview,digits,locale==='en'?'en':'bn')}</p>}</section>)}</div>}
  </div>;
}
