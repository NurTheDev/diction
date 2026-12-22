import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { getStaff } from '@/lib/admin/guard';
import { permitted } from './nav-items';
import { SectionTabTrack } from './section-tab-track';
import {
  activeTabKey,
  tabsForRole,
  type SectionKey,
} from "@/lib/admin/section-nav";

/**
 * UX-G · Persistent local navigation across one job family (Visitors, Fees & accounts, Academics,
 * Intake, People & access, Learning content). Rendered only when the role can open ≥ 2 of its doors.
 */
export async function AdminSectionTabs({
  section,
  role,
  pathname,
  search = {},
}: {
  section: SectionKey;
  role: string;
  pathname: string;
  search?: Record<string, string | string[] | undefined>;
}) {
  const viewer = await getStaff();
  const allowed = tabsForRole(section, role,viewer?.featurePermissions).filter(tab => permitted(tab.key,role,viewer?.featurePermissions));
  const tabs = section === "finance" && pathname === "/admin/reports"
    ? allowed.filter(tab => !["reportsDaily", "reportsMonthly", "reportsAudit", "reportsYear", "reportsProfit", "reportsMonthEnd"].includes(tab.key))
    : allowed;
  if (tabs.length < 2) return null;
  const t = await getTranslations("adminRedesign");
  const current = activeTabKey(tabs, pathname, search);
  return (
    <nav
      className="sec-tabs"
      aria-label={t(`sections.${section}`)}
      data-section-tabs={section}
    >
      <SectionTabTrack>
        {tabs.map((tab) => {
          const on = tab.key === current;
          return (
            <Link
              key={tab.key}
              href={tab.href}
              className={`sec-tab${on ? " is-active" : ""}`}
              aria-current={on ? "page" : undefined}
              data-section-tab={tab.key}
            >
              {t(`items.${tab.key}`)}
            </Link>
          );
        })}
      </SectionTabTrack>
    </nav>
  );
}
