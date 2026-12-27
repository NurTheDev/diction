"use client";
import { Link } from "@/i18n/navigation";
import { formatNumber, type Digits } from "@/lib/admin/format";
import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";
export function AdminChecklist({
  done = [false, false, false, false],
  digits = "bn",
  userId = "preview",
}: {
  done?: boolean[];
  digits?: Digits;
  userId?: string;
}) {
  const t = useTranslations("adminWork"),
    r = useTranslations("adminRedesign");
  const [show, setShow] = useState(false);
  useEffect(() => {
    try {
      setShow(
        localStorage.getItem(`admin-checklist-dismissed-${userId}`) !== "1",
      );
    } catch {
      setShow(true);
    }
  }, [userId]);
  if (!show || done.every(Boolean)) return null;
  const labels = r.raw("checkItems") as string[];
  const links = [
    "/admin/site-settings",
    "/admin/faculty",
    "/admin/content?kind=notice&new=1",
    "/admin/routine/master",
  ];
  const completed = done.filter(Boolean).length;
  return (
    <section className="admin-panel checklist">
      <details>
        <summary>
          <strong>{t("checklistTitle")}</strong>
          <span>
            {r("progress", {
              done: formatNumber(completed, digits),
              total: formatNumber(4, digits),
            })}
          </span>
        </summary>
        <div className="checklist-body">
          <progress
            value={completed}
            max={4}
            aria-label={r("progress", {
              done: formatNumber(completed, digits),
              total: formatNumber(4, digits),
            })}
          />
          <ul>
            {labels.map((label, i) => (
              <li key={label}>
                <label>
                  <input
                    type="checkbox"
                    checked={done[i]}
                    disabled
                    aria-label={label}
                  />{" "}
                  {label}
                </label>
                <Link className="admin-mini-button" href={links[i]}>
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
                  `admin-checklist-dismissed-${userId}`,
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
