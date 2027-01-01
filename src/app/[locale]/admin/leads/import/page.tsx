import { LeadImportWizard } from "@/components/admin/leads/lead-import-wizard";
import { requireArchiverPage } from "@/lib/admin/guard";
import { leadImportHistory } from "@/lib/leads/import-commit";
import { AdminSectionTabs } from "@/components/admin/section-tabs";

/**
 * R3 · The Visitor import wizard's own address, so the sweep and the sidebar reach it like any screen.
 * The page only guards and fetches the batch register; the wizard itself is the client component, and
 * every word it paints comes from the `leads` catalog in the language of the address.
 */
export default async function VisitorImportPage() {
  const user = await requireArchiverPage();
  const history = await leadImportHistory(20);
  return (
    <>
      <AdminSectionTabs section="visitors" role={user.role} pathname="/admin/leads/import" />
      <LeadImportWizard history={history} />
    </>
  );
}
