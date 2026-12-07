import { getTranslations } from "next-intl/server";
import { Bell, ArrowRight } from "lucide-react";
import { Link } from "@/i18n/navigation";
import { formatDate, type Digits } from "@/lib/admin/format";
import type { PortalNoticePeek } from "@/lib/portal/portal-notices";

/** Latest centre-wide + batch notices shared by the teacher and student home workspaces. */
export async function HomeNotices({
  items,
  allHref,
  digits,
  language,
}: {
  items: PortalNoticePeek[];
  allHref: string;
  digits: Digits;
  language: "bn" | "en";
}) {
  const t = await getTranslations("portalHome");
  return (
    <section className="ph-panel" data-portal-notices>
      <header className="ph-panel-head">
        <div className="ph-panel-title">
          <span className="ph-panel-icon" aria-hidden="true">
            <Bell size={17} />
          </span>
          <h2>{t("noticesTitle")}</h2>
        </div>
        <Link href={allHref} className="ph-link">
          {t("viewAllNotices")} <ArrowRight size={14} aria-hidden="true" />
        </Link>
      </header>
      {items.length === 0 ? (
        <p className="ph-empty">{t("noNotices")}</p>
      ) : (
        <ul className="ph-notice-list">
          {items.map((item) => (
            <li key={item.id} className="ph-notice-row">
              <Link href={item.href} className="ph-notice-link">
                <div className="ph-notice-top">
                  <strong>{item.title}</strong>
                  {item.centreWide && (
                    <span className="ph-chip">{t("centreNotice")}</span>
                  )}
                </div>
                {item.excerpt && <p>{item.excerpt}</p>}
                <div className="ph-meta">
                  {item.batchName && <span>{item.batchName}</span>}
                  {item.date && (
                    <time dateTime={item.date.slice(0, 10)}>
                      {formatDate(item.date.slice(0, 10), digits, language)}
                    </time>
                  )}
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
