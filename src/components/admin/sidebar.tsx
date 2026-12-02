"use client";
import { Link, usePathname } from "@/i18n/navigation";
import { formatNumber, type Digits } from "@/lib/admin/format";
import "@/sidebar.css";
import {
  ChevronDown,
  ClipboardList,
  GraduationCap,
  LayoutDashboard,
  Menu,
  Plus,
  Search,
  Star,
  X,
  type LucideIcon,
} from "lucide-react";
import { useTranslations } from "next-intl";
import Image from "next/image";
import { useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { navGroups, permitted } from "./nav-items";

/* O1 · the exam fold, by item key. One list here, so a screen joins the exam subject in one place. */
const EXAM_FOLD = ["centerExams", "modelTests", "practice"];

const GROUPS_STORE = "diction-admin-nav-groups";
const PINS_STORE = "diction-admin-nav-pins";
const MAX_PINS = 8;
/* A very short menu (a content editor has two screens) does not need a pinned shelf. */
const PIN_MIN_ITEMS = 9;

type NavItem = readonly [href: string, key: string, Icon: LucideIcon];
/* The menu as plain data. Grouping and permission still live in nav-items.ts — this only reads them. */
const groupsData: { key: string; items: readonly NavItem[] }[] = navGroups.map(
  (g) => ({ key: g.key, items: g.items as readonly NavItem[] }),
);
const allItems = groupsData.flatMap((g) =>
  g.items.map(([href, key, Icon]) => ({ href, key, Icon })),
);

/** Highlights the part of a label the visitor typed. */
function Mark({ text, q }: { text: string; q: string }) {
  if (!q) return <>{text}</>;
  const i = text.toLocaleLowerCase().indexOf(q);
  if (i < 0) return <>{text}</>;
  return (
    <>
      {text.slice(0, i)}
      <mark className="sbx-mark">{text.slice(i, i + q.length)}</mark>
      {text.slice(i + q.length)}
    </>
  );
}

export function Sidebar({
  preview = false,
  staffRole = "admin",
  counts,
  digits = "bn",
  mobileHeader,
}: {
  preview?: boolean;
  superadmin?: boolean;
  staffRole?: string;
  counts?: Record<string, number>;
  digits?: Digits;
  mobileHeader?: React.ReactNode;
}) {
  const t = useTranslations("adminRedesign"),
    leads = useTranslations("leads"),
    pathname = usePathname(),
    params = useSearchParams();
  const [open, setOpen] = useState(false),
    [search, setSearch] = useState(""),
    [pins, setPins] = useState<string[]>([]),
    [collapsed, setCollapsed] = useState<Record<string, boolean>>(() =>
      Object.fromEntries(
        groupsData.map((g) => [
          g.key,
          !g.items.some(([href, key]) => {
            const [path, q] = href.split("?");
            return (
              permitted(key, staffRole) &&
              (pathname === path ||
                (path !== "/admin" && pathname.startsWith(path + "/"))) &&
              (!q || q.split("=")[1] === (params.get("kind") || "blog"))
            );
          }),
        ]),
      ),
    ),
    [mobile, setMobile] = useState(false);
  const drawer = useRef<HTMLElement>(null),
    menuButton = useRef<HTMLButtonElement>(null),
    searchBox = useRef<HTMLInputElement>(null),
    navRef = useRef<HTMLElement>(null);

  /* Remembered group state and pins, read after mount so the server and first client render match. */
  useEffect(() => {
    try {
      setCollapsed((v) => ({
        ...v,
        ...JSON.parse(localStorage.getItem(GROUPS_STORE) || "{}"),
      }));
    } catch {}
    try {
      const saved = JSON.parse(localStorage.getItem(PINS_STORE) || "[]");
      if (Array.isArray(saved))
        setPins(
          saved
            .filter(
              (k): k is string =>
                typeof k === "string" && allItems.some((i) => i.key === k),
            )
            .slice(0, MAX_PINS),
        );
    } catch {}
  }, []);

  /* Open the group that holds the page you are on. */
  useEffect(() => {
    const currentKind = params.get("kind") || "blog";
    const group = groupsData.find((g) =>
      g.items.some(([href, key]) => {
        if (!permitted(key, staffRole)) return false;
        const [p, q] = href.split("?");
        return (
          (pathname === p ||
            (p !== "/admin" && pathname.startsWith(p + "/"))) &&
          (!q || q.split("=")[1] === currentKind)
        );
      }),
    );
    if (group)
      setCollapsed((v) => (v[group.key] ? { ...v, [group.key]: false } : v));
  }, [pathname, params, staffRole]);

  /* Bring the current page into view in a long menu — on arrival, on navigation, and when the drawer opens. */
  useEffect(() => {
    const id = window.setTimeout(() => {
      drawer.current
        ?.querySelector<HTMLElement>('[aria-current="page"]')
        ?.scrollIntoView({ block: "nearest" });
    }, 80);
    return () => window.clearTimeout(id);
  }, [pathname, params, open]);

  useEffect(() => {
    const mq = window.matchMedia("(max-width: 760px)");
    const update = () => setMobile(mq.matches);
    update();
    mq.addEventListener("change", update);
    return () => mq.removeEventListener("change", update);
  }, []);

  /* "/" jumps to the menu search from anywhere on a desktop screen. */
  useEffect(() => {
    if (mobile) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "/" || e.ctrlKey || e.metaKey || e.altKey) return;
      const el = e.target as HTMLElement | null;
      if (
        el &&
        (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName))
      )
        return;
      e.preventDefault();
      searchBox.current?.focus();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [mobile]);

  useEffect(() => {
    if (!open) return;
    drawer.current?.querySelector<HTMLElement>("button")?.focus();
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
        menuButton.current?.focus();
      }
      if (e.key === "Tab" && drawer.current) {
        const nodes = Array.from(
          drawer.current.querySelectorAll<HTMLElement>(
            "a[href],button:not([disabled]),input:not([disabled])",
          ),
        );
        if (!nodes.length) return;
        const first = nodes[0],
          last = nodes[nodes.length - 1];
        if (e.shiftKey && document.activeElement === first) {
          e.preventDefault();
          last.focus();
        } else if (!e.shiftKey && document.activeElement === last) {
          e.preventDefault();
          first.focus();
        }
      }
    };
    document.addEventListener("keydown", key);
    return () => document.removeEventListener("keydown", key);
  }, [open]);

  function toggle(key: string) {
    setCollapsed((v) => {
      const next = { ...v, [key]: !v[key] };
      try {
        localStorage.setItem(GROUPS_STORE, JSON.stringify(next));
      } catch {}
      return next;
    });
  }

  function togglePin(key: string) {
    const next = pins.includes(key)
      ? pins.filter((k) => k !== key)
      : [...pins, key].slice(-MAX_PINS);
    setPins(next);
    try {
      localStorage.setItem(PINS_STORE, JSON.stringify(next));
    } catch {}
  }

  /* Every menu entry the arrow keys may land on that is actually on screen. */
  const focusables = () =>
    Array.from(
      navRef.current?.querySelectorAll<HTMLElement>(
        "a.sbx-link, button.admin-group-toggle, summary",
      ) ?? [],
    ).filter((el) => el.offsetParent !== null);

  function onSearchKey(e: React.KeyboardEvent<HTMLInputElement>) {
    if (e.key === "Escape") {
      if (search) {
        e.stopPropagation();
        setSearch("");
      } else searchBox.current?.blur();
    } else if (e.key === "ArrowDown") {
      e.preventDefault();
      focusables()[0]?.focus();
    } else if (e.key === "Enter" && search.trim()) {
      e.preventDefault();
      navRef.current?.querySelector<HTMLAnchorElement>("a.sbx-link")?.click();
    }
  }

  function onNavKey(e: React.KeyboardEvent) {
    if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
    const list = focusables();
    const i = list.indexOf(document.activeElement as HTMLElement);
    if (i < 0) return;
    e.preventDefault();
    if (e.key === "ArrowDown") list[Math.min(i + 1, list.length - 1)]?.focus();
    else if (i === 0) searchBox.current?.focus();
    else list[i - 1]?.focus();
  }

  /**
   * A nav item carrying a query is only the current page when that query is the one in the address bar,
   * otherwise “Follow-ups” and “Visitors” both light up on one screen. `kind` keeps its old
   * default because content pages omit it for blog.
   */
  const matches = (pair: string) => {
    const [key, value] = pair.split("=");
    const current = params.get(key);
    return key === "kind" ? (current || "blog") === value : current === value;
  };
  const under = (path: string) =>
    pathname === path || (path !== "/admin" && pathname.startsWith(path + "/"));
  /* Only the deepest menu path that contains this page lights up: /admin/students/fees-grid is not also "Student list". */
  const deepest = allItems
    .map(({ href }) => href.split("?")[0])
    .filter(under)
    .sort((a, b) => b.length - a.length)[0];
  const active = (href: string): boolean => {
    const [path, q] = href.split("?");
    if (q) return pathname === path && q.split("&").every(matches);
    /* "Leads" stays dark when "Follow-ups" (/admin/leads?followUp=today) is the page. */
    return (
      under(path) &&
      path === deepest &&
      !allItems.some(
        ({ href: other }) => other.startsWith(path + "?") && active(other),
      )
    );
  };

  /** On the Visitors screens the bottom bar’s plus is quick-add: one tap, and Enter saves. */
  const onLeads =
    permitted("leads", staffRole) &&
    (pathname === "/admin/leads" || pathname.startsWith("/admin/leads/"));

  const q = search.trim().toLocaleLowerCase();
  const searching = q.length > 0;

  const groups = groupsData
    .map((g) => {
      const allowed = g.items.filter(([, key]) => permitted(key, staffRole));
      const groupHit =
        searching && t(`groups.${g.key}`).toLocaleLowerCase().includes(q);
      return {
        key: g.key,
        /* what a collapsed group still owes the eye: a count of what is waiting, and "you are in here" */
        count: allowed.reduce((n, [, key]) => n + (counts?.[key] ?? 0), 0),
        hasActive: allowed.some(([href]) => active(href)),
        items: allowed.filter(
          ([, key]) =>
            !searching ||
            groupHit ||
            t(`items.${key}`).toLocaleLowerCase().includes(q),
        ),
      };
    })
    .filter((g) => g.items.length);

  const visibleCount = allItems.filter((i) =>
    permitted(i.key, staffRole),
  ).length;
  const showPins = visibleCount >= PIN_MIN_ITEMS && !searching;
  const pinnedItems = pins
    .map((key) => allItems.find((i) => i.key === key))
    .filter(
      (i): i is (typeof allItems)[number] => !!i && permitted(i.key, staffRole),
    );
  const here = allItems.find(
    (i) => permitted(i.key, staffRole) && active(i.href),
  );

  const home =
    staffRole === "content_editor"
      ? "/admin/content?kind=blog"
      : staffRole === "exam_manager"
        ? "/admin/practice-tests"
        : "/admin";

  /** One row: the link, and beside it the star that pins it. */
  function row(
    href: string,
    key: string,
    Icon: LucideIcon,
    opts: { detail?: boolean; prefix?: string } = {},
  ) {
    const isActive = active(href);
    const isPinned = pins.includes(key);
    const label = t(`items.${key}`);
    const n = counts?.[key];
    return (
      <div
        className="sbx-row"
        key={`${opts.prefix || ""}${key}`}
        data-pinned={isPinned || undefined}>
        <Link
          href={
            preview && key === "achievements" ? "/achievement-preview" : href
          }
          onClick={() => {
            setOpen(false);
            if (search) setSearch("");
          }}
          className={`sbx-link ${isActive ? "selected" : ""}`}
          aria-current={isActive ? "page" : undefined}>
          <span className="sbx-ico">
            <Icon size={19} aria-hidden="true" />
          </span>
          <span className="sbx-text">
            <span>
              <Mark text={label} q={q} />
            </span>
            {opts.detail && <small>{t(`examDesc.${key}`)}</small>}
          </span>
          {n != null && n > 0 && (
            <span className="admin-nav-count sbx-count">
              {formatNumber(Math.min(n, 99), digits)}
              {n > 99 ? "+" : ""}
            </span>
          )}
        </Link>
        {visibleCount >= PIN_MIN_ITEMS && (
          <button
            type="button"
            className="sbx-pin"
            aria-pressed={isPinned}
            aria-label={`${isPinned ? t("unpin") : t("pin")}: ${label}`}
            title={isPinned ? t("unpin") : t("pin")}
            onClick={() => togglePin(key)}>
            <Star size={15} aria-hidden="true" />
          </button>
        )}
      </div>
    );
  }

  return (
    <>
      <div className="admin-mobilebar sbx-mobilebar">
        <Link href={home} className="admin-mobilebrand sbx-mobilebrand">
          Diction
        </Link>
        {here && <span className="sbx-here">{t(`items.${here.key}`)}</span>}
        <span className="admin-mobilebar-spacer" />
        {mobileHeader}
        <button
          ref={menuButton}
          type="button"
          className="sbx-menu-btn"
          onClick={() => setOpen(true)}
          aria-label={t("menu")}
          aria-expanded={open}>
          <Menu size={20} /> {t("menu")}
        </button>
      </div>
      {open && (
        <button
          className="admin-backdrop sbx-backdrop"
          aria-label={t("close")}
          onClick={() => setOpen(false)}
        />
      )}
      <aside
        ref={drawer}
        inert={mobile && !open ? true : undefined}
        className={`admin-sidebar sbx ${open ? "open" : ""}`}
        aria-label={t("menu")}>
        <div className="admin-brand">
          <Link href={home} className="sbx-brand-link">
            <Image src="/brand/logo.png" alt="Diction" width={53} height={42} />
            <span className="sbx-brand-text">
              <strong>{t("brand")}</strong>
              <small>{t("brandSub")}</small>
            </span>
          </Link>
          <button
            type="button"
            className="admin-drawer-close"
            onClick={() => setOpen(false)}
            aria-label={t("close")}>
            <X size={22} />
          </button>
        </div>
        <label className="admin-menu-search sbx-search">
          <Search size={18} aria-hidden="true" />
          <input
            ref={searchBox}
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            onKeyDown={onSearchKey}
            placeholder={t("search")}
            aria-label={t("search")}
            aria-keyshortcuts="/"
            autoComplete="off"
          />
          {search ? (
            <button
              type="button"
              className="sbx-search-clear"
              aria-label={t("clearSearch")}
              title={t("clearSearch")}
              onClick={() => {
                setSearch("");
                searchBox.current?.focus();
              }}>
              <X size={16} aria-hidden="true" />
            </button>
          ) : (
            <kbd className="sbx-kbd" aria-hidden="true">
              /
            </kbd>
          )}
        </label>
        <nav
          ref={navRef}
          className="admin-nav"
          aria-label={t("menu")}
          onKeyDown={onNavKey}>
          {showPins && (
            <div className="sbx-pinned">
              <div className="sbx-pin-head">
                <Star size={14} aria-hidden="true" />
                <span>{t("pinned")}</span>
              </div>
              {pinnedItems.length ? (
                pinnedItems.map(({ href, key, Icon }) =>
                  row(href, key, Icon, { prefix: "pin-" }),
                )
              ) : (
                <p className="sbx-pin-hint">{t("pinHint")}</p>
              )}
            </div>
          )}
          {groups.length ? (
            groups.map((g) => {
              const isOpen = searching || !collapsed[g.key];
              return (
                <div
                  key={g.key}
                  className="admin-nav-group"
                  data-active={g.hasActive || undefined}>
                  <button
                    type="button"
                    className="admin-group-toggle"
                    aria-expanded={isOpen}
                    onClick={() => toggle(g.key)}>
                    <span className="sbx-glabel">{t(`groups.${g.key}`)}</span>
                    {!isOpen && g.hasActive && (
                      <span className="sbx-gdot" aria-hidden="true" />
                    )}
                    {!isOpen && g.count > 0 && (
                      <span className="sbx-gcount">
                        {formatNumber(Math.min(g.count, 99), digits)}
                        {g.count > 99 ? "+" : ""}
                      </span>
                    )}
                    <ChevronDown
                      className="sbx-chev"
                      size={16}
                      aria-hidden="true"
                    />
                  </button>
                  {isOpen && (
                    <>
                      {g.items
                        .filter(([, key]) => !EXAM_FOLD.includes(key))
                        .map(([href, key, Icon]) => row(href, key, Icon))}
                      {g.items.some(([, key]) => EXAM_FOLD.includes(key)) && (
                        <details
                          className="admin-exams"
                          open={
                            searching ||
                            g.items.some(
                              ([href, key]) =>
                                EXAM_FOLD.includes(key) && active(href),
                            ) ||
                            undefined
                          }>
                          <summary>
                            <span className="sbx-ico">
                              <GraduationCap size={19} aria-hidden="true" />
                            </span>
                            <span className="sbx-summary-text">
                              {t("exams")}
                            </span>
                            <ChevronDown
                              className="sbx-chev"
                              size={16}
                              aria-hidden="true"
                            />
                          </summary>
                          {g.items
                            .filter(([, key]) => EXAM_FOLD.includes(key))
                            .map(([href, key, Icon]) =>
                              row(href, key, Icon, { detail: true }),
                            )}
                        </details>
                      )}
                    </>
                  )}
                </div>
              );
            })
          ) : (
            <div className="admin-menu-empty" role="status">
              <p>{t("noMenuResults")}</p>
              <button
                type="button"
                className="sbx-clear-btn"
                onClick={() => {
                  setSearch("");
                  searchBox.current?.focus();
                }}>
                {t("clearSearch")}
              </button>
            </div>
          )}
        </nav>
      </aside>
      <nav className="admin-bottom-nav sbx-bottom" aria-label={t("menu")}>
        <Link
          href={home}
          className={active(home) ? "on" : undefined}
          aria-current={active(home) ? "page" : undefined}>
          <LayoutDashboard size={20} />
          {t("items.overview")}
        </Link>
        {permitted("admissions", staffRole) && (
          <Link
            href="/admin/admissions"
            className={active("/admin/admissions") ? "on" : undefined}
            aria-current={active("/admin/admissions") ? "page" : undefined}>
            <ClipboardList size={20} />
            {t("items.admissions")}
          </Link>
        )}
        <Link
          className="sbx-bn-add"
          href={
            onLeads
              ? "/admin/leads?new=1"
              : staffRole === "exam_manager"
                ? "/admin/practice-tests"
                : "/admin/content?kind=blog&new=1"
          }>
          <span className="sbx-bn-plus">
            <Plus size={22} />
          </span>
          {onLeads ? leads("add") : t("new")}
        </Link>
        <button type="button" onClick={() => setOpen(true)}>
          <Menu size={20} />
          {t("menu")}
        </button>
      </nav>
    </>
  );
}
