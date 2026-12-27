"use client";
/**
 * The find-anything box: one search for students (with their fee one tap away), visitors, exams and receipts,
 * and under it the things the desk starts most. It opens over every admin page from the top bar, the phone's
 * bottom bar, Ctrl/⌘+K, or `/admin?find=words`; "/" stays the sidebar's menu search. Stale responses are dropped
 * by a monotonic request counter so a slow earlier keystroke can never overwrite a newer query.
 */
import {
  quickWorkspaceSearch,
  type WorkspaceSearchResult,
} from "@/actions/admin-workspace";
import { Link, usePathname } from "@/i18n/navigation";
import type { PermissionOverrides } from "@/lib/admin/individual-permissions";
import { FIND_EVENT, quickActionsFor, type FindRequest } from "@/lib/admin/quick-actions";
import {
  formatDate,
  formatDigits,
  type Digits,
} from "@/lib/admin/format";
import {
  AlertCircle,
  Bell,
  ClipboardCheck,
  Contact,
  FileText,
  Loader2,
  MessageSquare,
  Receipt,
  Search,
  UserCheck,
  UserPlus,
  Wallet,
  X,
  type LucideIcon,
} from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";

const ACTION_ICONS: Record<string, LucideIcon> = {
  student: UserPlus, fee: Wallet, visitor: Contact, attendance: UserCheck,
  exam: ClipboardCheck, notice: Bell, pdf: FileText, sms: MessageSquare,
};

export function AdminCommandBar({
  role,
  individualPermissions,
  digits,
}: {
  role: string;
  individualPermissions?: PermissionOverrides;
  digits: Digits;
}) {
  const actions = quickActionsFor(role, individualPermissions);
  const canAddStudent = actions.some((action) => action.key === "student");
  const t = useTranslations("adminRedesign.workspace");
  const menuT = useTranslations("adminRedesign");
  const closeT = useTranslations("formBox");
  const centerT = useTranslations("center");
  const examsT = useTranslations("exams");
  const locale = useLocale();
  const lang = locale === "en" ? "en" : "bn";
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<WorkspaceSearchResult | null>(null);
  const [retryTick, setRetryTick] = useState(0);
  const root = useRef<HTMLDialogElement>(null);
  const path = usePathname();
  const input = useRef<HTMLInputElement>(null);
  const seq = useRef(0);

  /* Ctrl+K / Cmd+K opens it from anywhere; so does any button that fires FIND_EVENT. */
  useEffect(() => {
    const show = ({ query: words, create }: FindRequest) => {
      if (words !== undefined) setQuery(words);
      setOpen(true);
      if (root.current && !root.current.open) root.current.showModal();
      /* On a phone the keyboard would cover the tiles somebody pressed "+" for. */
      if (!create || window.matchMedia("(pointer: fine)").matches) {
        input.current?.focus();
        input.current?.select();
      } else root.current?.focus();
    };
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        show({});
      }
    };
    const onFind = (e: Event) => show((e as CustomEvent<FindRequest>).detail);
    const asked = new URLSearchParams(window.location.search).get("find");
    if (asked) show({ query: asked.slice(0, 80) });
    document.addEventListener("keydown", onKey);
    window.addEventListener(FIND_EVENT, onFind);
    return () => {
      document.removeEventListener("keydown", onKey);
      window.removeEventListener(FIND_EVENT, onFind);
    };
  }, []);

  useEffect(() => {
    const q = query.trim();
    if (q.length < 2) {
      setResult(null);
      setLoading(false);
      return;
    }
    setLoading(true);
    const ticket = ++seq.current;
    const timer = window.setTimeout(async () => {
      try {
        const next = await quickWorkspaceSearch(q, lang);
        if (ticket === seq.current) setResult(next);
      } catch {
        if (ticket === seq.current)
          setResult({ ok: false, students: [], exams: [], visitors: [], receipts: [] });
      } finally {
        if (ticket === seq.current) setLoading(false);
      }
    }, 220);
    return () => window.clearTimeout(timer);
  }, [query, lang, retryTick]);

  /* Going to another page closes it, whichever way that happened. */
  useEffect(() => {
    root.current?.close();
  }, [path]);

  const q = query.trim();
  const ready = q.length >= 2;
  const showPanel = open && ready;
  const panelId = "wcb-results";

  function focusResult(delta: 1 | -1) {
    const links = Array.from(
      root.current?.querySelectorAll<HTMLAnchorElement>(
        `#${panelId} a[href]`,
      ) ?? [],
    );
    if (!links.length) return;
    const current = links.indexOf(document.activeElement as HTMLAnchorElement);
    const next =
      current < 0
        ? delta === 1
          ? 0
          : links.length - 1
        : (current + delta + links.length) % links.length;
    links[next]?.focus();
  }

  function onKeyDown(e: React.KeyboardEvent) {
    if (e.key === "ArrowDown" && showPanel) {
      e.preventDefault();
      focusResult(1);
    } else if (e.key === "ArrowUp" && showPanel) {
      e.preventDefault();
      focusResult(-1);
    }
  }

  const close = () => root.current?.close();
  const initialOf = (name: string) => Array.from(name.trim())[0] ?? "?";
  const hasHits =
    !!result?.ok &&
    (result.students.length > 0 ||
      result.exams.length > 0 ||
      result.visitors.length > 0 ||
      result.receipts.length > 0);

  return (
    <dialog
      ref={root}
      className="wcb"
      tabIndex={-1}
      aria-label={t("searchLabel")}
      onClose={() => {
        setOpen(false);
        setQuery("");
      }}
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) close();
      }}
      data-finder>
      <div className="wcb-bar">
        <div className="wcb-box" data-loading={loading || undefined}>
          <Search size={18} aria-hidden="true" className="wcb-lead" />
          <input
            ref={input}
            type="search"
            role="combobox"
            className="wcb-input"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setOpen(true);
            }}
            onKeyDown={onKeyDown}
            placeholder={t("searchPlaceholder")}
            aria-label={t("searchLabel")}
            aria-expanded={showPanel}
            aria-controls={panelId}
            aria-keyshortcuts="Control+K Meta+K"
            aria-autocomplete="list"
            autoComplete="off"
          />
          {query ? (
            <button
              type="button"
              className="wcb-clear"
              onClick={() => {
                setQuery("");
                input.current?.focus();
              }}
              aria-label={menuT("clearSearch")}
              title={menuT("clearSearch")}>
              <X size={15} aria-hidden="true" />
            </button>
          ) : (
            <button type="button" className="wcb-clear" onClick={close} aria-label={closeT("close")} data-finder-close>
              <X size={16} aria-hidden="true" />
            </button>
          )}
          {loading && (
            <Loader2 size={16} className="wcb-spin" aria-hidden="true" />
          )}
        </div>

        {!ready && (
          <div className="wcb-start">
            <p className="wcb-group-title">{menuT("start.title")}</p>
            <ul className="wcb-tiles">
              {actions.map(({ key, href }) => {
                const Icon = ACTION_ICONS[key];
                return (
                  <li key={key}>
                    <Link href={href} className="wcb-tile" data-quick={key} onClick={close}>
                      <span className="wcb-avatar" aria-hidden="true"><Icon size={18} /></span>
                      {menuT(`start.${key}`)}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        )}

        {showPanel && (
          <div
            id={panelId}
            className="wcb-panel"
            onKeyDown={onKeyDown}
            aria-live="polite">
            {loading && !result ? (
              <div className="wcb-state" role="status">
                <Loader2 size={18} className="wcb-spin" aria-hidden="true" />
                <span>{t("searching")}</span>
              </div>
            ) : result && !result.ok ? (
              <div className="wcb-state wcb-state-error" role="alert">
                <AlertCircle size={18} aria-hidden="true" />
                <span>{t("searchError")}</span>
                <button
                  type="button"
                  className="wcb-retry"
                  onClick={() => setRetryTick((n) => n + 1)}>
                  {t("retry")}
                </button>
              </div>
            ) : hasHits && result ? (
              <div className="wcb-groups">
                {result.students.length > 0 && (
                  <div className="wcb-group">
                    <p className="wcb-group-title">{t("students")}</p>
                    <ul className="wcb-list">
                      {result.students.map((s) => (
                        <li key={s.id} className="wcb-hit">
                          <Link
                            href={`/admin/students/${s.id}`}
                            className="wcb-hit-main"
                            onClick={close}>
                            <span className="wcb-avatar" aria-hidden="true">
                              {initialOf(s.name)}
                            </span>
                            <span className="wcb-hit-text">
                              <strong>{s.name}</strong>
                              <small>
                                {[
                                  s.studentCode,
                                  s.className,
                                  s.phone ? formatDigits(s.phone, digits) : "",
                                ]
                                  .filter(Boolean)
                                  .join(" · ")}
                              </small>
                            </span>
                            {s.status === "on_hold" && (
                              <span className="wcb-pill" data-tone="warn">
                                {centerT("onHold")}
                              </span>
                            )}
                          </Link>
                          <Link
                            href={`/admin/students/collect?student=${s.id}`}
                            className="wcb-hit-action"
                            onClick={close}
                            aria-label={`${t("collectFee")}: ${s.name}`}>
                            <Wallet size={15} aria-hidden="true" />
                            <span>{t("collectFee")}</span>
                          </Link>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
                {result.exams.length > 0 && (
                  <div className="wcb-group">
                    <p className="wcb-group-title">{t("exams")}</p>
                    <ul className="wcb-list">
                      {result.exams.map((exam) => (
                        <li key={exam.id} className="wcb-hit">
                          <Link
                            href={`/admin/center-exams/${exam.id}`}
                            className="wcb-hit-main"
                            onClick={close}>
                            <span className="wcb-avatar wcb-avatar-exam" aria-hidden="true">
                              <ClipboardCheck size={16} />
                            </span>
                            <span className="wcb-hit-text">
                              <strong>{exam.name}</strong>
                              <small>
                                {formatDate(
                                  `${exam.date}T00:00:00+06:00`,
                                  digits,
                                  lang,
                                )}
                              </small>
                            </span>
                            <span
                              className="wcb-pill"
                              data-tone={exam.status === "published" ? "good" : "warn"}>
                              {examsT(
                                exam.status === "published"
                                  ? "status.published"
                                  : "status.draft",
                              )}
                            </span>
                          </Link>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
                {result.visitors.length > 0 && (
                  <div className="wcb-group" data-search-visitors>
                    <p className="wcb-group-title">{t("visitors")}</p>
                    <ul className="wcb-list">
                      {result.visitors.map((v) => (
                        <li key={v.leadId} className="wcb-hit">
                          <Link
                            href={`/admin/leads/${v.leadId}`}
                            className="wcb-hit-main"
                            onClick={close}>
                            <span className="wcb-avatar wcb-avatar-exam" aria-hidden="true">
                              <Contact size={16} />
                            </span>
                            <span className="wcb-hit-text">
                              <strong>{v.name}</strong>
                              <small>
                                {[v.leadId, v.phone ? formatDigits(v.phone, digits) : ""]
                                  .filter(Boolean)
                                  .join(" · ")}
                              </small>
                            </span>
                          </Link>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
                {result.receipts.length > 0 && (
                  <div className="wcb-group" data-search-receipts>
                    <p className="wcb-group-title">{t("receipts")}</p>
                    <ul className="wcb-list">
                      {result.receipts.map((r) => (
                        <li key={`${r.studentId}-${r.receiptNo}`} className="wcb-hit">
                          <Link
                            href={`/admin/students/${r.studentId}`}
                            className="wcb-hit-main"
                            onClick={close}>
                            <span className="wcb-avatar wcb-avatar-exam" aria-hidden="true">
                              <Receipt size={16} />
                            </span>
                            <span className="wcb-hit-text">
                              <strong>
                                {formatDigits(r.receiptNo, digits)} · {r.name}
                              </strong>
                              <small>
                                {r.paidOn
                                  ? formatDate(`${r.paidOn}T00:00:00+06:00`, digits, lang)
                                  : "—"}
                              </small>
                            </span>
                            {r.void && (
                              <span className="wcb-pill" data-tone="warn">
                                {t("receiptVoid")}
                              </span>
                            )}
                          </Link>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            ) : !loading ? (
              <div className="wcb-empty">
                <p>{t("noResults", { query: q })}</p>
                {canAddStudent && (
                  <Link
                    href={`/admin/students?new=1&name=${encodeURIComponent(q)}`}
                    className="wcb-empty-cta"
                    onClick={close}>
                    <UserPlus size={16} aria-hidden="true" />
                    {t("addNamedStudent", { name: q })}
                  </Link>
                )}
              </div>
            ) : (
              <div className="wcb-state" role="status">
                <Loader2 size={18} className="wcb-spin" aria-hidden="true" />
                <span>{t("searching")}</span>
              </div>
            )}
          </div>
        )}
      </div>
    </dialog>
  );
}
