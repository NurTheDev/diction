"use client";
import { Link, usePathname, useRouter } from "@/i18n/navigation";
import { openFinder } from "@/lib/admin/quick-actions";
import { GO_SHORTCUTS, goTarget } from "@/lib/admin/shortcuts";
import { formatNumber, type Digits } from "@/lib/admin/format";
import {
  ChevronDown,
  ClipboardCheck,
  ClipboardList,
  Contact,
  GraduationCap,
  LayoutDashboard,
  Menu,
  MessageSquare,
  PanelLeftClose,
  PanelLeftOpen,
  Plus,
  School,
  Search,
  Settings,
  Star,
  Sun,
  Users,
  Wallet,
  X,
  type LucideIcon,
  FolderSearch,
} from "lucide-react";
import { useTranslations } from "next-intl";
import Image from "next/image";
import { useSearchParams } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  FOLD_ICONS,
  FOLD_MIN_ITEMS,
  NAV_FOLDS,
  foldOfItem,
  navGroups,
  permitted,
} from "./nav-items";
import type {PermissionOverrides} from '@/lib/admin/individual-permissions';
import { activeGroupState, flyoutTop, nextGroupState } from "./sidebar-state";

/* UX-G · Sub-folds (Money reports, Website pages, Courses, Data & history) are declared once in
   `NAV_FOLDS` inside nav-items.ts; expanded groups and rail flyouts both read them here. */
const GROUPS_STORE = "diction-admin-nav-groups";
const PINS_STORE = "diction-admin-nav-pins";
const RAIL_STORE = "diction-admin-rail";
const MAX_PINS = 8;
/* A very short menu (a content editor has two screens) does not need a pinned shelf. */
const PIN_MIN_ITEMS = 9;

/* Section icons are presentation only; grouping and permissions stay in nav-items.ts. */
const GROUP_ICONS: Record<string, LucideIcon> = {
  today: Sun,
  visitors: Contact,
  students: Users,
  classes: School,
  exams: ClipboardCheck,
  finance: Wallet,
  communication: MessageSquare,
  settings: Settings,
};

type NavItem = readonly [href: string, key: string, Icon: LucideIcon];
/* The menu as plain data. Grouping and permission still live in nav-items.ts — this only reads them. */
const groupsData: { key: string; items: readonly NavItem[] }[] = navGroups.map(
  (g) => ({ key: g.key, items: g.items as readonly NavItem[] }),
);
const allItems = groupsData.flatMap((g) =>
  g.items.map(([href, key, Icon]) => ({ href, key, Icon })),
);

const isTypingTarget = (el: HTMLElement | null) =>
  !!el &&
  (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName));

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
  individualPermissions,
  counts,
  digits = "bn",
  mobileHeader,
}: {
  preview?: boolean;
  superadmin?: boolean;
  staffRole?: string;
  individualPermissions?: PermissionOverrides;
  counts?: Record<string, number>;
  digits?: Digits;
  mobileHeader?: React.ReactNode;
}) {
  const visible=(key:string,role:string)=>permitted(key,role,individualPermissions);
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
              visible(key, staffRole) &&
              (pathname === path ||
                (path !== "/admin" && pathname.startsWith(path + "/"))) &&
              (!q || q.split("=")[1] === (params.get("kind") || "blog"))
            );
          }),
        ]),
      ),
    ),
    [mobile, setMobile] = useState(false),
    [rail, setRail] = useState(false),
    [flyout, setFlyout] = useState<{ key: string; top: number } | null>(null),
    [foldOverride, setFoldOverride] = useState<Record<string, boolean>>({});
  const drawer = useRef<HTMLElement>(null),
    menuButton = useRef<HTMLButtonElement>(null),
    searchBox = useRef<HTMLInputElement>(null),
    navRef = useRef<HTMLElement>(null),
    groupButtons = useRef<Record<string, HTMLButtonElement | null>>({}),
    flyoutRef = useRef<HTMLDivElement>(null);

  const railActive = rail && !mobile;

  const persistRail = useCallback((next: boolean) => {
    setRail(next);
    try {
      localStorage.setItem(RAIL_STORE, next ? "1" : "0");
    } catch {}
  }, []);

  /* Remembered group state, pins and rail width, read after mount so the server and first client render match. */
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
    try {
      const savedRail = localStorage.getItem(RAIL_STORE);
      if (savedRail === "1") setRail(true);
      else if (savedRail === "0") setRail(false);
      else
        setRail(
          window.matchMedia("(min-width: 761px) and (max-width: 1180px)")
            .matches,
        );
    } catch {}
  }, []);

  /* The shell column follows the rail so the workspace never overlaps the aside. */
  useEffect(() => {
    const shell = drawer.current?.closest(".admin-shell");
    if (!shell) return;
    if (railActive) shell.setAttribute("data-rail", "collapsed");
    else shell.removeAttribute("data-rail");
  }, [railActive]);

  /* Accordion: open the group that holds the page you are on, fold the rest so every section stays on screen. */
  useEffect(() => {
    const currentKind = params.get("kind") || "blog";
    const group = groupsData.find((g) =>
      g.items.some(([href, key]) => {
        if (!visible(key, staffRole)) return false;
        const [p, q] = href.split("?");
        return (
          (pathname === p ||
            (p !== "/admin" && pathname.startsWith(p + "/"))) &&
          (!q || q.split("=")[1] === currentKind)
        );
      }),
    );
    if (group) {
      const keys = groupsData.map((g) => g.key);
      const next = activeGroupState(keys, group.key);
      setCollapsed((v) => (keys.every((k) => v[k] === next[k]) ? v : next));
    }
    setFoldOverride({});
    setFlyout(null);
  }, [pathname, params, staffRole]);

  /* Bring the current page into view in a long menu — on arrival, on navigation, and when the drawer opens. */
  useEffect(() => {
    const id = window.setTimeout(() => {
      drawer.current
        ?.querySelector<HTMLElement>('.admin-nav [aria-current="page"]')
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

  useEffect(() => {
    if (!railActive) setFlyout(null);
  }, [railActive]);

  /* #38 · "g" then a letter jumps to a screen this role may open; "?" shows the list. */
  const router = useRouter();
  const [keysOpen, setKeysOpen] = useState(false);
  const goPending = useRef(0);

  /* Desktop shortcuts: "/" jumps to menu search (opening the rail first if needed); "[" folds or opens the rail. */
  useEffect(() => {
    if (mobile) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (isTypingTarget(e.target as HTMLElement | null)) return;
      if (Date.now() - goPending.current < 1500) {
        goPending.current = 0;
        const href = goTarget(e.key, (nav) => visible(nav, staffRole));
        if (href) {
          e.preventDefault();
          setKeysOpen(false);
          router.push(href);
        }
        return;
      }
      if (e.key === "g") {
        goPending.current = Date.now();
      } else if (e.key === "?") {
        e.preventDefault();
        setKeysOpen((open) => !open);
      } else if (e.key === "Escape") {
        setKeysOpen(false);
      } else if (e.key === "/") {
        e.preventDefault();
        if (railActive) {
          persistRail(false);
          requestAnimationFrame(() => searchBox.current?.focus());
        } else searchBox.current?.focus();
      } else if (e.key === "[") {
        e.preventDefault();
        persistRail(!railActive);
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [mobile, railActive, persistRail, router, staffRole, individualPermissions]);

  /* Close an open rail flyout on outside click, Escape, or window resize. */
  useEffect(() => {
    if (!flyout) return;
    const down = (e: PointerEvent) => {
      const node = e.target as Node;
      if (flyoutRef.current?.contains(node)) return;
      if (groupButtons.current[flyout.key]?.contains(node)) return;
      setFlyout(null);
    };
    const esc = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        setFlyout(null);
        groupButtons.current[flyout.key]?.focus();
      }
    };
    const resize = () => setFlyout(null);
    document.addEventListener("pointerdown", down);
    document.addEventListener("keydown", esc);
    window.addEventListener("resize", resize);
    return () => {
      document.removeEventListener("pointerdown", down);
      document.removeEventListener("keydown", esc);
      window.removeEventListener("resize", resize);
    };
  }, [flyout]);

  useEffect(() => {
    if (!open) return;
    drawer.current
      ?.querySelector<HTMLElement>("button.admin-drawer-close")
      ?.focus();
    const key = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setOpen(false);
        menuButton.current?.focus();
      }
      if (e.key === "Tab" && drawer.current) {
        const nodes = Array.from(
          drawer.current.querySelectorAll<HTMLElement>(
            "a[href],button:not([disabled]),input:not([disabled]),summary",
          ),
        ).filter((el) => el.getClientRects().length > 0);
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
      /* Opening one section folds the others: all eight headers stay inside one screen height. */
      const next = nextGroupState(
        groupsData.map((g) => g.key),
        v,
        key,
      );
      try {
        localStorage.setItem(GROUPS_STORE, JSON.stringify(next));
      } catch {}
      return next;
    });
  }

  function openFlyoutFor(key: string, focusFirst = false) {
    if (flyout?.key === key) {
      setFlyout(null);
      return;
    }
    const btn = groupButtons.current[key];
    if (!btn) return;
    const top = flyoutTop(btn.getBoundingClientRect().top, window.innerHeight);
    setFlyout({ key, top });
    if (focusFirst)
      requestAnimationFrame(() =>
        flyoutRef.current?.querySelector<HTMLElement>("a.sbx-link")?.focus(),
      );
  }

  function expandAndSearch() {
    persistRail(false);
    requestAnimationFrame(() => searchBox.current?.focus());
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

  /* Every menu entry the arrow keys may land on that is actually on screen (getClientRects also sees fixed flyouts). */
  const focusables = () =>
    Array.from(
      navRef.current?.querySelectorAll<HTMLElement>(
        "a.sbx-link, a.sbx-dock-link, .admin-group-toggle, summary",
      ) ?? [],
    ).filter((el) => el.getClientRects().length > 0);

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
    const target = e.target as HTMLElement;
    if (
      e.key === "ArrowRight" &&
      railActive &&
      target.matches("button.admin-group-toggle")
    ) {
      e.preventDefault();
      const key = target.dataset.group;
      if (key) openFlyoutFor(key, true);
      return;
    }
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
    visible("leads", staffRole) &&
    (pathname === "/admin/leads" || pathname.startsWith("/admin/leads/"));

  const q = search.trim().toLocaleLowerCase();
  const searching = q.length > 0;

  const groups = groupsData
    .map((g) => {
      const allowed = g.items.filter(([, key]) => visible(key, staffRole));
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
    visible(i.key, staffRole),
  ).length;
  const showPins = visibleCount >= PIN_MIN_ITEMS && !searching;
  const pinnedItems = pins
    .map((key) => allItems.find((i) => i.key === key))
    .filter(
      (i): i is (typeof allItems)[number] => !!i && visible(i.key, staffRole),
    );
  const here = allItems.find(
    (i) => visible(i.key, staffRole) && active(i.href),
  );

  const home =
    staffRole === "content_editor"
      ? "/admin/content?kind=blog"
      : staffRole === "exam_manager"
        ? "/admin/practice-tests"
        : "/admin";

  /* The phone bar's second place: the student list, or the first screen this role works on. */
  const second = ["centerStudents", "admissions", "centerExams", "blog"]
    .map((key) => allItems.find((item) => item.key === key && visible(key, staffRole)))
    .find(Boolean);

  const leaveMenu = () => {
    setOpen(false);
    setFlyout(null);
    if (search) setSearch("");
  };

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
        data-pinned={isPinned || undefined}
      >
        <Link
          href={
            preview && key === "achievements" ? "/achievement-preview" : href
          }
          onClick={leaveMenu}
          className={`sbx-link ${isActive ? "selected" : ""}`}
          aria-current={isActive ? "page" : undefined}
        >
          <span className="sbx-ico">
            <Icon size={18} aria-hidden="true" />
          </span>
          <span className="sbx-text">
            <span>
              <Mark text={label} q={q} />
            </span>
            {opts.detail && t.has(`foldDesc.${key}`) && (
              <small title={t(`foldDesc.${key}`)}>{t(`foldDesc.${key}`)}</small>
            )}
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
            onClick={() => togglePin(key)}
          >
            <Star size={15} aria-hidden="true" />
          </button>
        )}
      </div>
    );
  }

  /** Is a sub-fold open? The current page or a search opens it. */
  function isFoldOpen(key: string, hasActive: boolean) {
    if (searching) return true;
    if (foldOverride[key] !== undefined) return foldOverride[key];
    return hasActive;
  }

  /** Shared by the expanded group pane and the rail flyout so every fold renders in one place. */
  function renderGroupItems(g: (typeof groups)[number]) {
    const foldable = g.items.length >= FOLD_MIN_ITEMS;
    const folds = foldable
      ? NAV_FOLDS.filter(
          (f) =>
            f.group === g.key && g.items.some(([, k]) => f.items.includes(k)),
        )
      : [];
    const foldedKeys = new Set(folds.flatMap((f) => f.items));
    const renderedFolds = new Set<string>();
    return (
      <div className="sbx-group-body" data-searching={searching || undefined}>
        {g.items.map(([href, key, Icon]) => {
          if (!foldedKeys.has(key)) return row(href, key, Icon);
          const fold = foldOfItem(key);
          if (!fold || renderedFolds.has(fold.key)) return null;
          renderedFolds.add(fold.key);
          const foldItems = g.items.filter(([, k]) => fold.items.includes(k));
          const FoldIcon = FOLD_ICONS[fold.key] ?? GraduationCap;
          const hasActive = foldItems.some(([h]) => active(h));
          const foldCount = foldItems.reduce(
            (n, [, k]) => n + (counts?.[k] ?? 0),
            0,
          );
          const isOpen = isFoldOpen(fold.key, hasActive);
          return (
            <details
              key={`fold-${fold.key}`}
              className="admin-exams admin-subfold"
              data-fold={fold.key}
              open={isOpen || undefined}
              onToggle={(e) => {
                const next = e.currentTarget.open;
                if (next !== isOpen)
                  setFoldOverride((v) => ({ ...v, [fold.key]: next }));
              }}
            >
              <summary>
                <span className="sbx-ico">
                  <FoldIcon size={18} aria-hidden="true" />
                </span>
                <span className="sbx-summary-text">
                  {t(`folds.${fold.key}`)}
                </span>
                {!hasActive && foldCount > 0 && (
                  <span className="admin-nav-count sbx-count">
                    {formatNumber(Math.min(foldCount, 99), digits)}
                    {foldCount > 99 ? "+" : ""}
                  </span>
                )}
                <ChevronDown
                  className="sbx-chev"
                  size={15}
                  aria-hidden="true"
                />
              </summary>
              {foldItems.map(([h, k, I]) => row(h, k, I, { detail: true }))}
            </details>
          );
        })}
      </div>
    );
  }

  return (
    <>
      {keysOpen && (
        <div className="admin-keys" role="dialog" aria-label={t("shortcutsTitle")} data-admin-keys>
          <div className="admin-keys-head">
            <strong>{t("shortcutsTitle")}</strong>
            <button type="button" onClick={() => setKeysOpen(false)} aria-label={t("clearSearch")}>
              <X size={16} aria-hidden="true" />
            </button>
          </div>
          <ul>
            {GO_SHORTCUTS.filter((s) => visible(s.nav, staffRole)).map((s) => (
              <li key={s.letter}><kbd>g</kbd> <kbd>{s.letter}</kbd> <span>{t(`items.${s.nav}`)}</span></li>
            ))}
            <li><kbd>/</kbd> <span>{t("search")}</span></li>
            <li><kbd>[</kbd> <span>{t("shortcutsRail")}</span></li>
            <li><kbd>?</kbd> <span>{t("shortcutsTitle")}</span></li>
          </ul>
        </div>
      )}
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
          aria-expanded={open}
        >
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
        aria-label={t("menu")}
      >
        <div className="admin-brand">
          <Link
            href={home}
            className="sbx-brand-link"
            title={railActive ? t("brand") : undefined}
          >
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
            aria-label={t("close")}
          >
            <X size={22} />
          </button>
        </div>
        <button
          type="button"
          className="sbx-rail-search-btn"
          onClick={expandAndSearch}
          aria-label={t("search")}
          title={`${t("search")} (/)`}
          tabIndex={railActive ? 0 : -1}
        >
          <Search size={18} aria-hidden="true" />
        </button>
        <label className="admin-menu-search sbx-search">
          <Search size={17} aria-hidden="true" />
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
            tabIndex={railActive ? -1 : 0}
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
              }}
            >
              <X size={16} aria-hidden="true" />
            </button>
          ) : (
            <kbd className="sbx-kbd" aria-hidden="true">
              /
            </kbd>
          )}
        </label>
        {search.trim().length >= 2 && (staffRole === "admin" || staffRole === "superadmin") && (
          <Link
            href={`/admin?find=${encodeURIComponent(search.trim())}`}
            className="sbx-record-search"
            onClick={(e) => {
              e.preventDefault();
              openFinder({ query: search.trim() });
              leaveMenu();
            }}
            data-record-search
          >
            <FolderSearch size={15} aria-hidden="true" />
            <span>{t("searchRecords", { query: search.trim() })}</span>
          </Link>
        )}
        <nav
          ref={navRef}
          className="admin-nav"
          aria-label={t("menu")}
          onKeyDown={onNavKey}
        >
          {showPins && pinnedItems.length > 0 && (
            <div className="sbx-pinned">
              <div className="sbx-pin-head" title={t("pinHint")}>
                <Star size={13} aria-hidden="true" />
                <span>{t("pinned")}</span>
              </div>
              <div className="sbx-pin-dock">
                {pinnedItems.map(({ href, key, Icon }) => {
                  const isActive = active(href);
                  const label = t(`items.${key}`);
                  return (
                    <Link
                      key={`dock-${key}`}
                      href={
                        preview && key === "achievements"
                          ? "/achievement-preview"
                          : href
                      }
                      onClick={leaveMenu}
                      className={`sbx-dock-link ${isActive ? "selected" : ""}`}
                      aria-current={isActive ? "page" : undefined}
                      aria-label={label}
                      title={label}
                    >
                      <Icon size={16} aria-hidden="true" />
                      {(counts?.[key] ?? 0) > 0 && (
                        <span className="sbx-dock-dot" aria-hidden="true" />
                      )}
                    </Link>
                  );
                })}
              </div>
              <div className="sbx-pin-list">
                {pinnedItems.map(({ href, key, Icon }) =>
                  row(href, key, Icon, { prefix: "pin-" }),
                )}
              </div>
            </div>
          )}
          {groups.length ? (
            groups.map((g) => {
              const GroupIcon = GROUP_ICONS[g.key] ?? LayoutDashboard;
              const groupTitle = t(`groups.${g.key}`);
              const isOpen = railActive
                ? flyout?.key === g.key
                : searching || !collapsed[g.key];
              const face = (
                <>
                  <span className="sbx-gicon" aria-hidden="true">
                    <GroupIcon size={16} />
                  </span>
                  <span className="sbx-glabel">{groupTitle}</span>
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
                    size={15}
                    aria-hidden="true"
                  />
                </>
              );
              return (
                <div
                  key={g.key}
                  className="admin-nav-group"
                  data-active={g.hasActive || undefined}
                >
                  {/* A click on a section opens its main screen and its list. The rail shows a flyout, and the
                      phone drawer only unfolds, because following a link there closes the drawer. */}
                  {railActive || mobile || searching ? (
                    <button
                      ref={(el) => {
                        groupButtons.current[g.key] = el;
                      }}
                      type="button"
                      className="admin-group-toggle"
                      data-group={g.key}
                      aria-expanded={isOpen}
                      aria-controls={
                        railActive && isOpen ? `sbx-flyout-${g.key}` : undefined
                      }
                      title={railActive ? groupTitle : undefined}
                      onClick={(e) => {
                        if (railActive) openFlyoutFor(g.key, e.detail === 0);
                        else toggle(g.key);
                      }}
                    >
                      {face}
                    </button>
                  ) : (
                    <Link
                      href={g.items[0][0]}
                      className="admin-group-toggle"
                      data-group={g.key}
                      aria-expanded={isOpen}
                      onClick={() => {
                        if (!isOpen) toggle(g.key);
                      }}
                    >
                      {face}
                    </Link>
                  )}
                  {isOpen &&
                    (railActive && flyout ? (
                      <div
                        ref={flyoutRef}
                        id={`sbx-flyout-${g.key}`}
                        className="sbx-flyout"
                        role="region"
                        aria-label={groupTitle}
                        style={{
                          top: flyout.top,
                          insetInlineStart:
                            "calc(var(--admin-rail-collapsed-w, 76px) + 4px)",
                        }}
                      >
                        <div className="sbx-flyout-head">
                          <GroupIcon size={16} aria-hidden="true" />
                          <span>{groupTitle}</span>
                          <small>
                            {t("sectionItems", {
                              count: formatNumber(g.items.length, digits),
                            })}
                          </small>
                        </div>
                        {renderGroupItems(g)}
                      </div>
                    ) : (
                      renderGroupItems(g)
                    ))}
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
                }}
              >
                {t("clearSearch")}
              </button>
            </div>
          )}
        </nav>
        <div className="sbx-rail-footer">
          <button
            type="button"
            className="sbx-rail-toggle"
            onClick={() => persistRail(!railActive)}
            aria-label={railActive ? t("expandSidebar") : t("collapseSidebar")}
            aria-keyshortcuts="["
            title={`${railActive ? t("expandSidebar") : t("collapseSidebar")} ([)`}
          >
            {railActive ? (
              <PanelLeftOpen size={17} aria-hidden="true" />
            ) : (
              <PanelLeftClose size={17} aria-hidden="true" />
            )}
            <span className="sbx-rail-toggle-text">{t("collapseSidebar")}</span>
            <kbd className="sbx-kbd" aria-hidden="true">
              [
            </kbd>
          </button>
        </div>
      </aside>
      <nav className="admin-bottom-nav sbx-bottom" aria-label={t("menu")}>
        <Link
          href={home}
          className={active(home) ? "on" : undefined}
          aria-current={active(home) ? "page" : undefined}
        >
          <LayoutDashboard size={20} />
          {t("items.overview")}
        </Link>
        {second && (
          <Link
            href={second.href}
            className={active(second.href) ? "on" : undefined}
            aria-current={active(second.href) ? "page" : undefined}
          >
            <second.Icon size={20} />
            {t(`items.${second.key}`)}
          </Link>
        )}
        {onLeads ? (
          <Link className="sbx-bn-add" href="/admin/leads?new=1">
            <span className="sbx-bn-plus">
              <Plus size={22} />
            </span>
            {leads("add")}
          </Link>
        ) : (
          <button type="button" className="sbx-bn-add" onClick={() => openFinder({ create: true })}>
            <span className="sbx-bn-plus">
              <Plus size={22} />
            </span>
            {t("start.new")}
          </button>
        )}
        <button type="button" onClick={() => setOpen(true)}>
          <Menu size={20} />
          {t("menu")}
        </button>
      </nav>
    </>
  );
}
