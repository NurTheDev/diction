import { searchCenterStudents } from "@/actions/center-students";
import {
  CenterClassForm,
  CenterStudentForm,
} from "@/components/admin/center-forms";
import { CenterStudentList } from "@/components/admin/center-student-list";
import { Link } from "@/i18n/navigation";
import { dashboardDigits } from "@/lib/admin/digits";
import { requireAdminPage } from "@/lib/admin/guard";
import { dhakaCalendar } from "@/lib/center/month-status";
import { smsDialogData } from "@/lib/center/sms-dialog-data";
import { CenterClassGroup } from "@/models/CenterRecords";
import { getTranslations } from "next-intl/server";
export const dynamic = "force-dynamic";
type Group = {
  _id: unknown;
  name: { bn: string; en: string };
  academicYear: number;
  shift: string;
  monthlyFee?: number;
  feeFree?: boolean;
};
export default async function Students({
  params,
  searchParams,
}: {
  params: Promise<{ locale: string }>;
  searchParams: Promise<{
    new?: string;
    name?: string;
    q?: string;
    class?: string;
    status?: string;
    page?: string;
  }>;
}) {
  const admin = await requireAdminPage(),
    { locale } = await params,
    digits = await dashboardDigits(admin.id),
    query = await searchParams,
    t = await getTranslations("center");
  const { year, month, day } = dhakaCalendar(new Date());
  const today = `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
  const tMore =
    await getTranslations(
      "nav",
    ); /* F-07 · a class's own price travels with the class, so picking one on an enrolment fills the fee the
   centre already advertises instead of leaving the operator to remember it. */
  const groups = await CenterClassGroup.find({ active: true })
    .select("name academicYear shift monthlyFee feeFree")
    .sort({ academicYear: -1, order: 1, "name.bn": 1 })
    .limit(200)
    .lean<Group[]>();
  const choices = groups.map((g) => ({
    id: String(g._id),
    name: (locale === "en" ? g.name.en : g.name.bn) || g.name.bn,
    year: g.academicYear,
    shift: g.shift || "",
    monthlyFee: Number(g.monthlyFee) || 0,
    feeFree: g.feeFree === true,
  }));
  if (query.new === "1")
    return (
      <>
        <div className="admin-heading">
          <div>
            <h1>{t("new")}</h1>
            <p>{t("desc")}</p>
          </div>
          <Link href="/admin/students" className="admin-mini-button">
            {t("back")}
          </Link>
        </div>
        <p className="notice-box">{t("newDataNotice")}</p>
        {!choices.length && (
          <p className="admin-feedback error">{t("noClass")}</p>
        )}
        <CenterClassForm year={year} digits={digits} />
        <section className="admin-panel">
          <div className="admin-panel-body">
            <CenterStudentForm
              classes={choices}
              year={year}
              month={month}
              today={today}
              digits={digits}
              initialName={(query.name || "").trim().slice(0, 120) || undefined}
              presetClassId={
                query.class && choices.some((c) => c.id === query.class)
                  ? query.class
                  : undefined
              }
            />
          </div>
        </section>
      </>
    );
  const [initial, sms] = await Promise.all([
    searchCenterStudents({ q: "", classId: "", status: "", page: 1 }),
    smsDialogData(),
  ]);
  return (
    <>
      <div className="admin-heading">
        <div>
          <h1>{t("title")}</h1>
          <p>{t("desc")}</p>
        </div>
        <div className="center-student-actions">
          <details className="admin-more admin-page-more">
            <summary>{tMore("more")}</summary>
            <div className="admin-more-body">
              <Link href="/admin/students/removed">{t("links.removed")}</Link>
              <Link href="/admin/students/classes">{t("links.classes")}</Link>
              <Link href="/admin/center-exams">{t("links.exams")}</Link>
              <Link href="/admin/students/legacy-review">
                {t("links.legacyReview")}
              </Link>
              <Link href="/admin/students/dues">{t("links.dues")}</Link>
              <Link href="/admin/students/fees-grid">{t("links.feeGrid")}</Link>
              <Link href="/admin/students/import">
                {t("links.sheetPreview")}
              </Link>
            </div>
          </details>
          <Link href="/admin/students?new=1" className="button button-navy">
            + {t("new")}
          </Link>
        </div>
      </div>
      <p className="notice-box">{t("newDataNotice")}</p>
      <CenterStudentList
        initial={initial}
        classes={choices}
        digits={digits}
        sms={sms}
        canManage={admin.role === "admin" || admin.role === "superadmin"}
        maySendSms={admin.role === "admin" || admin.role === "superadmin"}
      />
    </>
  );
}
