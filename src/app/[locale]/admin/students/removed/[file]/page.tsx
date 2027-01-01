import { getTranslations } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { Link } from '@/i18n/navigation';
import { requireAdminPage } from '@/lib/admin/guard';
import { dashboardDigits } from '@/lib/admin/digits';
import { formatDate, formatDigits, formatNumber } from '@/lib/admin/format';
import { studentFile, yearOf } from '@/lib/cloud/archive';
import type { Line } from '@/lib/cloud/rows';
import { OldStudentTools } from '@/components/admin/students/old-students';
import { OldYearView } from '@/components/admin/classes/old-year';
import { CloudFile } from '@/models/CloudFile';
export const dynamic = 'force-dynamic';

type Words = { bn?: string; en?: string };
type Student = { _id: unknown; name: Words; studentId: string; fatherName?: string; guardianName?: string; guardianPhone?: string; studentPhone?: string; school?: string; address?: string; notes?: string; admissionDate?: string; removal?: { leaveDate?: string; reason?: string } };
type Payment = { _id: unknown; paidOn?: string; type: string; month?: number; academicYear: number; amount: number; receiptNo?: string; status: string };
type Result = { _id: unknown; exam: unknown; total: number; fullTotal: number; percentage: number; grade?: string; position?: number };
type Exam = { _id: unknown; name: Words; date: string };

/** A student whose record left the database: read from the cloud, on this page only. */
export default async function OldStudent({ params }: { params: Promise<{ locale: string; file: string }> }) {
  const admin = await requireAdminPage(), { locale, file } = await params, digits = await dashboardDigits(admin.id);
  const [t, c, e] = await Promise.all([getTranslations('center.cloud.old'), getTranslations('center'), getTranslations('exams')]);
  const money = (await getTranslations('common'))('currency');
  const language = locale === 'en' ? 'en' : 'bn', n = (value: number) => formatNumber(value, digits), say = (words?: Words) => (language === 'en' ? words?.en : words?.bn) || words?.bn || '—';
  const card = /^[a-f\d]{24}$/i.test(file) ? await CloudFile.findOne({ _id: file, kind: 'student' }).lean() : null;
  if (!card) notFound();
  let lines: Line[] | null = null;
  try { lines = await studentFile(file); } catch (error) { console.error('Old student could not be read.', error); }
  const back = <Link className="text-link" href="/admin/students/removed">← {t('list')}</Link>;
  if (!lines) return <div data-old-student="unread">{back}<h1>{card.label?.name}</h1><p role="alert" className="notice-box">{t('errors.error')}</p></div>;
  const of = <T,>(name: string) => lines!.filter((line) => line.c === name).map((line) => line.d as unknown as T);
  const x = of<Student>('centerstudents')[0], exams = new Map(of<Exam>('centerexams').map((exam) => [String(exam._id), exam]));
  const payments = of<Payment>('centerpayments').sort((a, b) => String(b.paidOn || '').localeCompare(String(a.paidOn || '')));
  const results = of<Result>('centerexamresults').sort((a, b) => String(exams.get(String(b.exam))?.date || '').localeCompare(String(exams.get(String(a.exam))?.date || '')));
  const months = c.raw('monthNames') as string[], paid = payments.filter((row) => row.status === 'valid').reduce((sum, row) => sum + row.amount, 0);
  const facts = ([[t('guardian'), x.guardianName], [t('guardianPhone'), formatDigits(x.guardianPhone || '', digits)], [t('studentPhone'), formatDigits(x.studentPhone || '', digits)], [t('school'), x.school], [t('address'), x.address], [c('admissionDate'), x.admissionDate && formatDate(x.admissionDate, digits, language)], [t('left'), x.removal?.leaveDate && formatDate(x.removal.leaveDate, digits, language)], [t('reason'), x.removal?.reason], [t('notes'), x.notes]] as [string, string | undefined][]).filter(([, value]) => value);
  return <div data-old-student="read">
    <div className="admin-heading"><div>{back}<h1>{say(x.name)}</h1><p>{formatDigits(x.studentId, digits)}{card.label?.className ? ` · ${card.label.className}` : ''}</p></div></div>
    <p className="notice-box">{t('from', { date: formatDate(card.createdAt, digits, language) })}</p>
    <OldStudentTools id={file} name={say(x.name)} canErase={admin.role === 'superadmin'} />
    <section className="admin-panel"><div className="admin-panel-body"><dl className="student-detail-facts">{facts.map(([label, value]) => <div className="student-detail-fact" key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl></div></section>
    <section className="admin-panel" data-old-payments><div className="admin-panel-head"><h2>{c('paymentHistory')}</h2><strong>{money}{n(paid)}</strong></div><div className="admin-panel-body">
      {payments.length ? <div className="admin-table-wrap"><table className="admin-table admin-responsive-table"><thead><tr><th>{t('date')}</th><th>{t('for')}</th><th>{t('amount')}</th><th>{t('receipt')}</th></tr></thead>
        <tbody>{payments.map((row) => <tr key={String(row._id)}><td data-label={t('date')}>{row.paidOn ? formatDate(row.paidOn, digits, language) : '—'}</td>
          <td data-label={t('for')}>{row.type === 'monthly' && row.month ? `${months[row.month - 1]} ${n(row.academicYear)}` : t(`types.${row.type}`)}</td>
          <td data-label={t('amount')}>{money}{n(row.amount)}{row.status === 'void' ? ` (${t('void')})` : ''}</td><td data-label={t('receipt')}>{row.receiptNo ? formatDigits(row.receiptNo, digits) : '—'}</td></tr>)}</tbody></table></div> : <p>{t('none')}</p>}
    </div></section>
    <section className="admin-panel" data-old-results><div className="admin-panel-head"><h2>{e('results.tab')}</h2></div><div className="admin-panel-body">
      {results.length ? <div className="admin-table-wrap"><table className="admin-table admin-responsive-table"><thead><tr><th>{t('exam')}</th><th>{t('date')}</th><th>{t('marks')}</th><th>{t('grade')}</th></tr></thead>
        <tbody>{results.map((row) => { const exam = exams.get(String(row.exam)); return <tr key={String(row._id)}><td data-label={t('exam')}>{say(exam?.name)}</td><td data-label={t('date')}>{exam ? formatDate(exam.date, digits, language) : '—'}</td>
          <td data-label={t('marks')}>{n(row.total)} / {n(row.fullTotal)}</td><td data-label={t('grade')}>{row.grade || '—'}</td></tr>; })}</tbody></table></div> : <p>{t('none')}</p>}
    </div></section>
    <section className="admin-panel"><div className="admin-panel-head"><h2>{t('attendance')}</h2></div><div className="admin-panel-body"><OldYearView year={yearOf(String(x._id), lines)} digits={digits} language={language} /></div></section>
  </div>;
}
