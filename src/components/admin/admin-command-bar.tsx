"use client";
/**
 * UX-D · Overview command bar.
 *
 * One box to find a student (and take their fee in one tap) or jump to an exam, beside the two doors an
 * administrator opens most: Add student and New exam. Ctrl/⌘+K focuses it from anywhere on the dashboard;
 * "/" stays the sidebar's menu search. Stale responses are dropped by a monotonic request counter so a
 * slow earlier keystroke can never overwrite a newer query.
 */
import {
  quickWorkspaceSearch,
  type WorkspaceSearchResult,
} from "@/actions/admin-workspace";
import { Link } from "@/i18n/navigation";
import {
  formatDate,
  formatDigits,
  type Digits,
} from "@/lib/admin/format";
import {
  AlertCircle,
  CalendarCheck,
  ClipboardCheck,
  Contact,
  Loader2,
  Plus,
  Receipt,
  Search,
  UserPlus,
  Wallet,
  X,
} from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";

export function AdminCommandBar({
  canAddStudent,
  canCreateExam,
  digits,
  showCreate = true,
  initialQuery = "",
}: {
  showCreate?: boolean;
  initialQuery?: string;
  canAddStudent: boolean;
  canCreateExam: boolean;
  digits: Digits;
}) {
  const t = useTranslations("adminRedesign.workspace");
  const menuT = useTranslations("adminRedesign");
  const centerT = useTranslations("center");
  const examsT = useTranslations("exams");
  const locale = useLocale();
  const lang = locale === "en" ? "en" : "bn";
  const [query, setQuery] = useState(initialQuery);
  const [open, setOpen] = useState(!!initialQuery);
  const [loading, setLoading] = useState(false);
  const [result, setResult] = useState<WorkspaceSearchResult | null>(null);
  const [retryTick, setRetryTick] = useState(0);
  const root = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const seq = useRef(0);

  /* Ctrl+K / Cmd+K focuses workspace search from anywhere except when already typing in a field. */
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        input.current?.focus();
        input.current?.select();
        setOpen(true);
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => {
    if (initialQuery) input.current?.focus();
  }, [initialQuery]);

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

  useEffect(() => {
    if (!open) return;
    const down = (e: PointerEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", down);
    return () => document.removeEventListener("pointerdown", down);
  }, [open]);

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
    } else if (e.key === "Escape") {
      e.stopPropagation();
      if (query) setQuery("");
      else {
        setOpen(false);
        input.current?.blur();
      }
    }
  }

  const close = () => setOpen(false);
  const initialOf = (name: string) => Array.from(name.trim())[0] ?? "?";
  const hasHits =
    !!result?.ok &&
    (result.students.length > 0 ||
      result.exams.length > 0 ||
      result.visitors.length > 0 ||
      result.receipts.length > 0);

  return (
    <section className="wcb" aria-label={t("searchLabel")}>
      <div className="wcb-bar" ref={root}>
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
            onFocus={() => setOpen(true)}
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
            <kbd className="wcb-kbd" aria-hidden="true">
              Ctrl K
            </kbd>
          )}
          {loading && (
            <Loader2 size={16} className="wcb-spin" aria-hidden="true" />
          )}
        </div>

        {showCreate && (canAddStudent || canCreateExam) && (
          <div className="wcb-create">
            {canAddStudent && (
              <Link href="/admin/students?new=1" className="wcb-btn wcb-btn-primary">
                <UserPlus size={17} aria-hidden="true" />
                <span>{t("addStudent")}</span>
              </Link>
            )}
            {canCreateExam && (
              <Link href="/admin/center-exams?new=1" className="wcb-btn wcb-btn-outline">
                <Plus size={17} aria-hidden="true" />
                <span>{t("newExam")}</span>
              </Link>
            )}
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
      <p className="wcb-hint">
        <CalendarCheck size={13} aria-hidden="true" />
        <span>{t("searchHint")}</span>
      </p>
    </section>
  );
}
