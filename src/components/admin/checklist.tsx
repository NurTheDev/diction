"use client";
import { Link } from "@/i18n/navigation";
import { formatNumber, type Digits } from "@/lib/admin/format";
import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";
/** What the center needs before it opens its doors here; each line ticks itself from the records. */
const DOORS = {
  site: "/admin/site-settings",
  fees: "/admin/classes",
  routine: "/admin/routine/master",
  teacherLogin: "/admin/faculty",
  teacherPhoto: "/admin/faculty",
  notice: "/admin/content?kind=notice&new=1",
  gallery: "/admin/content?kind=gallery&new=1",
  backup: "/admin/backup",
};
export type Readiness = Partial<Record<keyof typeof DOORS, boolean>>;
export function AdminChecklist({
  done = {},
  digits = "bn",
  userId = "preview",
}: {
  done?: Readiness;
  digits?: Digits;
  userId?: string;
}) {
  const t = useTranslations("adminWork"),
    r = useTranslations("adminRedesign");
  const items = (Object.keys(DOORS) as (keyof typeof DOORS)[]).filter((key) => key in done);
  const [show, setShow] = useState(false);
  useEffect(() => {
    try {
      setShow(
        localStorage.getItem(`admin-launch-list-dismissed-${userId}`) !== "1",
      );
    } catch {
      setShow(true);
    }
  }, [userId]);
  if (!show || items.every((key) => done[key])) return null;
  const completed = items.filter((key) => done[key]).length;
  return (
    <section className="admin-panel checklist">
      <details>
        <summary>
          <strong>{t("checklistTitle")}</strong>
          <span>
            {r("progress", {
              done: formatNumber(completed, digits),
              total: formatNumber(items.length, digits),
            })}
          </span>
        </summary>
        <div className="checklist-body">
          <progress
            value={completed}
            max={items.length}
            aria-label={r("progress", {
              done: formatNumber(completed, digits),
              total: formatNumber(items.length, digits),
            })}
          />
          <ul>
            {items.map((key) => (
              <li key={key}>
                <label>
                  <input
                    type="checkbox"
                    checked={done[key]}
                    disabled
                    aria-label={r(`checkItems.${key}`)}
                  />{" "}
                  {r(`checkItems.${key}`)}
                </label>
                <Link className="admin-mini-button" href={DOORS[key]}>
                  {r("view")}
                </Link>
              </li>
            ))}
          </ul>
          <button
            className="admin-mini-button"
            type="button"
            onClick={() => {
              try {
                localStorage.setItem(
                  `admin-launch-list-dismissed-${userId}`,
                  "1",
                );
              } catch {}
              setShow(false);
            }}>
            {t("dismiss")}
          </button>
        </div>
      </details>
    </section>
  );
}
