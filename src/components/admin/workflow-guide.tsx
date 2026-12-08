import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";

export type WorkflowKind = "materials" | "sheets" | "model" | "practice" |
  "batchNotice" | "publicNotice" | "invoices";
const destinations: Record<WorkflowKind, string> = {
  materials: "/admin/public-sheets",
  sheets: "/admin/materials",
  model: "/admin/practice-tests",
  practice: "/admin/model-tests",
  batchNotice: "/admin/content?kind=notice",
  publicNotice: "/admin/portal-notices",
  invoices: "/admin/students/collect",
};

/** Explain different audiences and ledgers without pretending these screens share records. */
export async function WorkflowGuide({ kind }: { kind: WorkflowKind }) {
  const t = await getTranslations("workflowGuide");
  return (
    <aside className="workflow-guide" data-workflow-guide={kind}>
      <div>
        <strong>{t(`${kind}.title`)}</strong>
        <p>{t(`${kind}.body`)}</p>
      </div>
      <Link href={destinations[kind]}>{t(`${kind}.link`)} →</Link>
    </aside>
  );
}
