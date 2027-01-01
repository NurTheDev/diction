"use client";
import {
  collectCenterCash,
  voidCenterCashAction,
  undoCenterCashAction,
  type CashState,
} from "@/actions/center-cash";
import {
  collectDueStudents,
  loadCashStudent,
  setCenterDueDay,
  setSiblingDiscountPercent,
  todayCenterCash,
} from "@/actions/center-daily";
import { siblingSuggestion } from "@/lib/center/discount-rules";
import { advanceMonthlyOffer, matchesDue, nextReceipt, repeatMonthlyOffer, type CollectDueRow } from "@/lib/center/collect-list";
import {nextDueIndex,typingTarget} from "@/lib/center/collect-shortcuts";
import {keypadValue} from "@/lib/center/desk-keypad";
const LAST_RECEIPT_KEY = "diction-center-last-receipt";
import {
  searchCenterStudents,
  type CenterSearchItem,
} from "@/actions/center-students";
import { formatDigits } from "@/lib/admin/format";
import { monthNames, type MonthTable } from "@/lib/admin/months";
import { useLocale, useTranslations } from "next-intl";
import { useEffect, useRef, useState } from "react";
import { BanglaDate } from "@/components/admin/bangla-date";
import { FamilyCollection } from "./family-collection";
import SendSmsDialog from "@/components/admin/sms/send-sms-dialog";

type Student = Awaited<ReturnType<typeof loadCashStudent>>;
type Today = Awaited<ReturnType<typeof todayCenterCash>>;
/* A stored month status is data; the operator reads a word. Checked by tests/i18n-catalog.test.ts. */
const COLLECTION_STATUS_LABEL_KEYS: Record<string, string> = {
  NOT_APPLICABLE: "statusLabels.notApplicable",
  HELD: "statusLabels.held",
  WAIVED: "statusLabels.waived",
  UPCOMING: "statusLabels.upcoming",
  PAID: "statusLabels.paid",
  PARTIAL: "statusLabels.partial",
  PENDING: "statusLabels.pending",
  DUE: "statusLabels.due",
};
const num = (v: string) =>
  v.replace(/[\u09e6-\u09ef]/g, (c) => String(c.charCodeAt(0) - 0x09e6)).trim();
/* An extra fee kind is a stored code on the row; the operator reads a word. Checked by tests/i18n-catalog.test.ts. */
const EXTRA_FEE_LABEL_KEYS: Record<string, string> = {
  admission: "extraLabels.admission",
  exam_fee: "extraLabels.examFee",
  other: "extraLabels.other",
};

const COLLECTION_ERROR_MESSAGE_KEYS: Record<string, string> = {
  INVALID_PAYMENT: "errors.invalidPayment",
  INVALID_RECEIPT: "errors.invalidReceipt",
  EXAM_RECEIPT_USED: "errors.examReceiptUsed",
  FUTURE_PAYMENT_DATE: "errors.futurePaymentDate",
  STUDENT_UNAVAILABLE: "errors.studentUnavailable",
  ON_HOLD_ADVANCE_NOT_SUPPORTED: "errors.onHoldNotSupported",
  MONTH_ALREADY_PAID: "errors.monthAlreadyPaid",
  EXTRA_REQUIRES_NOTE: "errors.extraRequiresNote",
  MONTH_UNAVAILABLE: "errors.monthUnavailable",
  MONTH_BEFORE_START: "errors.monthBeforeStart",
  RECEIPT_LINE_ALREADY_USED: "errors.receiptLineAlreadyUsed",
  REQUEST_ID_CONFLICT: "errors.requestIdConflict",
  RECEIPT_REQUIRED: "errors.receiptRequired",
  PICK_A_MONTH: "errors.pickAMonth",
  VALID_AMOUNT: "errors.validAmount",
  VALID_DISCOUNT: "errors.validDiscount",
  DISCOUNT_TOO_HIGH: "errors.discountTooHigh",
  SAVE_FAILED: "errors.saveFailed",
  VOID_FAILED: "errors.voidFailed",
};
export function DailyCollection({
  initial,
  initialMonth,
  initialExtra,
  initialToday,
  sms,
}: {
  initial: Student | null;
  initialMonth: number;
  initialExtra: string;
  initialToday: Today;
  sms: {
    templates: {
      key: string;
      name: string;
      body: string;
      active: boolean;
      edited: boolean;
    }[];
    institutePhone: string;
  };
}) {
  const t = useTranslations("daily"),
    common = useTranslations("common"),
    currency = common("currency"),
    months = monthNames(common.raw("months") as MonthTable);
  const en = useLocale() === "en",
    money = (n: number) =>
      new Intl.NumberFormat(en ? "en-IN" : "bn-BD").format(n),
    dg = (v: string | number) => formatDigits(String(v), en ? "en" : "bn");
  const ts = useTranslations("sms");
  const [student, setStudent] = useState<Student | null>(initial),
    [familyMode, setFamilyMode] = useState(false),
    [year, setYear] = useState(
      initial?.year || Number(initialToday.today.slice(0, 4)),
    ),
    [query, setQuery] = useState(""),
    [results, setResults] = useState<CenterSearchItem[]>([]),
    [recent, setRecent] = useState<{ id: string; name: string }[]>([]),
    [selected, setSelected] = useState<Record<number, string>>(() =>
      initial && initialMonth > 0
        ? {
            [initialMonth]: String(
              Math.max(0, initial.months[initialMonth - 1].due),
            ),
          }
        : {},
    ),
    [edit, setEdit] = useState<number | null>(null),
    [receipt, setReceipt] = useState(""),
    [date, setDate] = useState(initialToday.today),
    [note, setNote] = useState(""),
    [discount, setDiscount] = useState(""),
    [showNote, setShowNote] = useState(false),
    [extra, setExtra] = useState(false),
    [extraTypes, setExtraTypes] = useState<Record<string, string>>(
      initialExtra ? { [initialExtra]: "" } : {},
    ),
    [otherLabel, setOtherLabel] = useState(""),
    [sharedReason, setSharedReason] = useState(""),
    [state, setState] = useState<CashState>({ status: "idle" }),
    [busy, setBusy] = useState(false),
    [undoNow,setUndoNow]=useState(()=>Date.now()),
    [undoBusy,setUndoBusy]=useState(false),
    [undoError,setUndoError]=useState(""),
    [today, setToday] = useState(initialToday),
    [receiptOpen, setReceiptOpen] = useState(false),
    [dueDay, setDueDay] = useState(String(initialToday.dueDay)),
    [siblingPct, setSiblingPct] = useState(String(initialToday.siblingPercent ?? 0)),
    [settingMessage, setSettingMessage] = useState(""),
    [smsOpen, setSmsOpen] = useState(false),
    [dueList, setDueList] = useState<{ rows: CollectDueRow[]; partial: boolean } | null>(null),
    [dueClass, setDueClass] = useState(""),
    [dueFilter, setDueFilter] = useState(""),
    [dueActive,setDueActive]=useState(-1),
    [deskMode,setDeskMode]=useState(false),
    [keypadTarget,setKeypadTarget]=useState("receipt");
  const dueFilterRef=useRef<HTMLInputElement>(null),
    dueListRef=useRef<HTMLUListElement>(null),
    searchRef = useRef<HTMLInputElement>(null),
    receiptRef = useRef<HTMLInputElement>(null),
    seq = useRef(0),
    saving = useRef(false);
  useEffect(()=>{if(!state.undoUntil||state.status!=='ok')return;const timer=window.setInterval(()=>setUndoNow(Date.now()),250);return ()=>window.clearInterval(timer)},[state.undoUntil,state.status]);
  useEffect(()=>{try{setDeskMode(localStorage.getItem("diction-collect-desk-mode")==="on")}catch{}},[]);
  function toggleDesk(){setDeskMode(old=>{const next=!old;try{localStorage.setItem("diction-collect-desk-mode",next?"on":"off")}catch{}return next})}
  function keyPress(key:string){
    if(keypadTarget==="receipt")setReceipt(value=>keypadValue(value,key));
    else if(keypadTarget==="discount"){setDiscount(value=>keypadValue(value,key));setState({status:"idle"})}
    else if(keypadTarget.startsWith("month:")){const month=Number(keypadTarget.slice(6));if(month in selected)setSelected(old=>({...old,[month]:keypadValue(old[month],key)}))}
    else if(keypadTarget.startsWith("extra:")){const kind=keypadTarget.slice(6);if(extraTypes[kind]!==undefined)setExtraTypes(old=>({...old,[kind]:keypadValue(old[kind],key)}))}
    document.querySelector<HTMLInputElement>(`[data-desk-key-input="${keypadTarget}"]`)?.focus();
  }
  async function loadDues() {
    try {
      setDueList(await collectDueStudents());
    } catch {
      setDueList({ rows: [], partial: true });
    }
  }
  useEffect(() => {
    void loadDues();
  }, []);
  useEffect(() => {
    try {
      const raw = JSON.parse(
        localStorage.getItem("diction-center-recent") || "[]",
      );
      if (Array.isArray(raw))
        setRecent(
          raw
            .filter(
              (x) => typeof x.id === "string" && typeof x.name === "string",
            )
            .slice(0, 5),
        );
    } catch {}
  }, []);
  useEffect(() => {
    if (query.trim().length < 2) {
      seq.current++;
      setResults([]);
      return;
    }
    const token = ++seq.current,
      t = setTimeout(() => {
        void searchCenterStudents({
          q: query,
          classId: "",
          status: "",
          page: 1,
        }).then((r) => {
          if (seq.current === token) setResults(r.items);
        });
      }, 220);
    return () => clearTimeout(t);
  }, [query]);
  useEffect(() => {
    if (Object.keys(selected).length) {
      receiptRef.current?.focus();
      receiptRef.current?.select();
    }
  }, [Object.keys(selected).length]);
  async function choose(id: string, nextYear = year, month?: number, repeat = false) {
    try {
      let s = await loadCashStudent(id, nextYear);
      const offer = repeat ? repeatMonthlyOffer(s) : null;
      if (repeat && offer && offer.year !== nextYear) {
        s = await loadCashStudent(id, offer.year);
      }
      const currentOffer = repeat ? repeatMonthlyOffer(s) : null;
      setStudent(s);
      setDueActive(-1);
      setFamilyMode(false);
      setYear(s.year);
      /* One click from the dues list: tick the oldest owed month with what it owes, so the desk only
         types the receipt number. The operator still sees and can change every chip before saving. */
      const first = month ? s.months[month - 1] : undefined;
      /* This desk's receipt book counts up: offer the number after the last one saved here. It is shown
         selected, so typing replaces it and Enter accepts it; nothing is saved without the operator. */
      let suggested = "";
      try {
        suggested = nextReceipt(localStorage.getItem(LAST_RECEIPT_KEY));
      } catch {}
      setReceipt(suggested ? dg(suggested) : "");
      setSelected(
        repeat
          ? currentOffer && currentOffer.year === s.year
            ? { [currentOffer.month]: String(currentOffer.amount) }
            : {}
          : first && first.due > 0 && !["HELD", "WAIVED", "NOT_APPLICABLE"].includes(first.status)
            ? { [first.month]: String(first.due) }
            : {},
      );
      setEdit(null);
      setKeypadTarget("receipt");
      setNote("");
      setDiscount("");
      setExtra(false);
      setExtraTypes({});
      setOtherLabel("");
      setShowNote(false);
      setSharedReason("");
      setState({ status: "idle" });
      setQuery("");
      setResults([]);
      const list = [
        { id: s.id, name: s.name },
        ...recent.filter((x) => x.id !== s.id),
      ].slice(0, 5);
      setRecent(list);
      localStorage.setItem("diction-center-recent", JSON.stringify(list));
    } catch {
      setState({ status: "error", message: "STUDENT_UNAVAILABLE" });
    }
  }
  function toggle(m: number) {
    if (!student) return;
    const cell = student.months[m - 1];
    if (["HELD", "WAIVED", "NOT_APPLICABLE"].includes(cell.status)) return;
    setSelected((old) => {
      const n = { ...old };
      if (m in n) delete n[m];
      else n[m] = String(cell.due || cell.fee);
      return n;
    });
    setState({ status: "idle" });
  }
  const entries = Object.entries(selected).sort(
      (a, b) => Number(a[0]) - Number(b[0]),
    ),
    amounts = entries.map(([, x]) => Number(num(x))),
    other = Object.values(extraTypes)
      .filter(Boolean)
      .map((x) => Number(num(x))),
    total = [...amounts, ...other].reduce((a, b) => a + b, 0),
    /* Group 3: what the desk let go, and what actually came into the drawer. The month is settled by
       the fee on the chip above; the discount is the part the centre did not ask for. */
    discountAmount = Number(num(discount)) || 0,
    cashTaken = Math.max(0, total - discountAmount),
    siblingRaw = student && student.siblings > 0 && student.siblingPercent > 0
      ? siblingSuggestion({
          percent: student.siblingPercent,
          siblings: student.siblings,
          monthlyLines: Object.entries(selected).sort(([a], [b]) => Number(a) - Number(b)).map(([, v]) => Number(num(v)) || 0).filter((v) => v > 0),
        })
      : null,
    siblingHint = siblingRaw && siblingRaw.amount > 0 ? siblingRaw : null,
    same = amounts.length > 0 && amounts.every((x) => x === amounts[0]),
    oldest = student?.months.find(
      (m) => m.due > 0 && ["DUE", "PARTIAL", "PENDING"].includes(m.status),
    )?.month,
    repeatOffer = student ? repeatMonthlyOffer(student) : null,
    advanceToday = {year:Number(today.today.slice(0,4)),month:Number(today.today.slice(5,7))},
    advanceOffers = student ? ([2,3,6] as const).map(count=>advanceMonthlyOffer(student,advanceToday,count)) : [];
  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (saving.current || !student) return;
    if (!num(receipt)) {
      setState({ status: "error", message: "RECEIPT_REQUIRED" });
      receiptRef.current?.focus();
      return;
    }
    if (!/^\d+$/.test(num(receipt))) {
      setState({ status: "error", message: "INVALID_RECEIPT" });
      return;
    }
    if (!entries.length && !other.length) {
      setState({ status: "error", message: "PICK_A_MONTH" });
      return;
    }
    if (
      [...amounts, ...other].some((x) => !Number.isSafeInteger(x) || x <= 0)
    ) {
      setState({ status: "error", message: "VALID_AMOUNT" });
      return;
    }
    if (discountAmount < 0 || !Number.isSafeInteger(discountAmount)) {
      setState({ status: "error", message: "VALID_DISCOUNT" });
      return;
    }
    if (discountAmount >= total) {
      setState({ status: "error", message: "DISCOUNT_TOO_HIGH" });
      return;
    }
    if (
      entries.some(
        ([m]) =>
          student.months[Number(m) - 1].paid >=
          student.months[Number(m) - 1].fee,
      ) &&
      (!extra || !note.trim())
    ) {
      setState({ status: "error", message: "MONTH_ALREADY_PAID" });
      return;
    }
    if (
      state.message === "SHARED_RECEIPT_NEEDS_CONFIRMATION" &&
      !sharedReason.trim()
    ) {
      setState({ ...state, message: "SHARED_RECEIPT_NEEDS_CONFIRMATION" });
      return;
    }
    const data = {
      student: student.id,
      year,
      receipt: num(receipt),
      date,
      note,
      discount: discountAmount,
      extra,
      selected,
      extraTypes,
      otherLabel,
      shared: state.message === "SHARED_RECEIPT_NEEDS_CONFIRMATION",
      sharedReason,
      sharedSeen: state.conflictFingerprint || "",
    };
    const payload = JSON.stringify(data);
    let requestId = crypto.randomUUID();
    try {
      const prior = JSON.parse(
        sessionStorage.getItem("diction-center-cash-request") || "null",
      );
      if (prior?.payload === payload && typeof prior.id === "string")
        requestId = prior.id;
      sessionStorage.setItem(
        "diction-center-cash-request",
        JSON.stringify({ payload, id: requestId }),
      );
    } catch {}
    const f = new FormData();
    f.set("student", student.id);
    f.set("requestId", requestId);
    f.set("academicYear", String(year));
    f.set("receiptNo", receipt);
    f.set("paidOn", date);
    f.set("note", note);
    if (extra) f.set("allowExtra", "on");
    if (data.shared) {
      f.set("allowShared", "on");
      f.set("sharedReason", sharedReason);
      f.set("sharedSeen", state.conflictFingerprint || "");
    }
    for (const [m, a] of entries) f.set(`month-${m}`, a);
    for (const [k, v] of Object.entries(extraTypes)) if (v) f.set(k, v);
    f.set("otherLabel", otherLabel);
    if (discountAmount > 0) f.set("discount", String(discountAmount));
    saving.current = true;
    setBusy(true);
    try {
      const r = await collectCenterCash({ status: "idle" }, f);
      setState(r);
      setUndoNow(Date.now());
      setUndoError("");
      if (r.status === "ok") {
        try {
          localStorage.setItem(LAST_RECEIPT_KEY, num(receipt));
        } catch {}
        setReceiptOpen(true);
        setToday(await todayCenterCash());
        setStudent(await loadCashStudent(student.id, year));
      }
    } catch {
      setState({ status: "error", message: "SAVE_FAILED" });
    } finally {
      saving.current = false;
      setBusy(false);
    }
  }
  async function undoLast(){
    if(!state.batchId||undoBusy||!state.undoUntil||Date.now()>=state.undoUntil)return;
    setUndoBusy(true);setUndoError("");
    try{const result=await undoCenterCashAction(state.batchId);if(!result.ok){setUndoError(result.message||"UNDO_EXPIRED");setUndoNow(Date.now());return}next("dues");setToday(await todayCenterCash())}catch{setUndoError("UNDO_EXPIRED")}finally{setUndoBusy(false)}
  }
  function next(focus: "search"|"dues" = "search") {
    sessionStorage.removeItem("diction-center-cash-request");
    setStudent(null);
    setFamilyMode(false);
    setSelected({});
    setReceipt("");
    setNote("");
    setDiscount("");
    setSharedReason("");
    setState({ status: "idle" });
    setUndoError("");
    setReceiptOpen(false);
    setExtraTypes({});
    setExtra(false);
    setQuery("");
    void loadDues();
    setTimeout(() => (focus==="dues"?dueFilterRef:searchRef).current?.focus(), 0);
  }
  const dueRows=dueList?.rows.filter(r=>(!dueClass||r.classId===dueClass)&&matchesDue(r,dueFilter))||[];
  const dueIds=dueRows.map(row=>row.id).join('|');
  useEffect(()=>{setDueActive(-1)},[dueFilter,dueClass,dueIds]);
  useEffect(()=>{
    const onKey=(event:KeyboardEvent)=>{
      if(event.altKey||event.ctrlKey||event.metaKey||event.isComposing||event.repeat&&event.key==='/')return;
      if(receiptOpen||smsOpen||document.querySelector('dialog[open],[role="dialog"][aria-modal="true"]'))return;
      const rowButton=event.target instanceof Element?event.target.closest<HTMLButtonElement>('[data-due-student]'):null;
      const inFilter=event.target===dueFilterRef.current;
      const draft=!!student&&state.status!=='ok'&&(Object.keys(selected).length>0||receipt.trim()!==''||note.trim()!==''||discount.trim()!==''||Object.values(extraTypes).some(Boolean)||familyMode);
      if(event.key==='/'){
        if(typingTarget(event.target))return;
        event.preventDefault();
        if(student){if(!draft||window.confirm(t('discardDraft')))next('dues');return}
        if(query.trim().length>=2)setQuery('');
        setTimeout(()=>dueFilterRef.current?.focus(),0);
        return;
      }
      if(event.key==='Escape'){
        if(student){
          event.preventDefault();
          if(!draft||window.confirm(t('discardDraft')))next('dues');
        }else if(rowButton){event.preventDefault();dueFilterRef.current?.focus()}
        return;
      }
      if(student||query.trim().length>=2||!dueList||!dueRows.length)return;
      if(event.key!=='ArrowDown'&&event.key!=='ArrowUp')return;
      if(typingTarget(event.target)&&!inFilter)return;
      if(!inFilter&&!rowButton&&event.target!==document.body&&event.target!==document.documentElement)return;
      const current=rowButton?dueRows.findIndex(row=>row.id===rowButton.dataset.dueStudent):dueActive;
      const index=nextDueIndex(current,dueRows.length,event.key==='ArrowDown'?1:-1);
      if(index<0)return;
      event.preventDefault();
      setDueActive(index);
      dueListRef.current?.querySelectorAll<HTMLButtonElement>('[data-due-student]')[index]?.focus();
    };
    window.addEventListener('keydown',onKey);
    return ()=>window.removeEventListener('keydown',onKey);
  },[student,query,dueList,dueIds,dueRows.length,dueActive,receiptOpen,smsOpen,state.status,selected,receipt,note,discount,extraTypes,familyMode,t]);
  async function voidReceipt(id: string, sid: string) {
    const reason = window.prompt(t("voidPrompt"));
    if (!reason?.trim()) return;
    const f = new FormData();
    f.set("batchId", id);
    f.set("student", sid);
    f.set("reason", reason);
    f.set("confirm", "YES");
    const r = await voidCenterCashAction(f);
    if (!r.ok) {
      setState({ status: "error", message: r.message || "VOID_FAILED" });
      return;
    }
    setToday(await todayCenterCash());
    if (student?.id === sid) setStudent(await loadCashStudent(sid, year));
  }
  return (
    <div className="daily-layout" data-desk-mode={deskMode}>
      <section className="admin-panel daily-entry">
        <div className="admin-panel-body">
          <div className="daily-desk-header"><h1>{t("title")}</h1><button type="button" className="admin-mini-button" aria-pressed={deskMode} data-desk-toggle="" onClick={toggleDesk}>{t(deskMode?"deskModeOff":"deskModeOn")}</button></div>
          <p className="daily-intro">{t("deskHelp")}</p>
          {!deskMode&&<details className="daily-settings">
            <summary>
              {t("dueDaySummary", { dueDay: dg(today.dueDay) })}
            </summary>
            <label>
              {t("dayLabel")}
              <input
                className="admin-input daily-year"
                inputMode="numeric"
                value={dueDay}
                onChange={(e) => setDueDay(e.target.value)}
              />
            </label>
            <button
              type="button"
              className="admin-mini-button"
              onClick={() => {
                void (async () => {
                  const r = await setCenterDueDay(dueDay);
                  setSettingMessage(
                    r.ok ? t("settingSaved") : t(r.errorKey || "settingFailed"),
                  );
                  if (r.ok) {
                    setToday(await todayCenterCash());
                    if (student)
                      setStudent(await loadCashStudent(student.id, year));
                  }
                })();
              }}>
              {t("saveDayButton")}
            </button>
            {/* #10 · the sibling rule: an admin sets the percent; 0 is off. It is only ever suggested below. */}
            <label>
              {t("siblingLabel")}
              <input
                className="admin-input daily-year"
                inputMode="numeric"
                value={siblingPct}
                data-sibling-percent
                onChange={(e) => setSiblingPct(e.target.value)}
              />
            </label>
            <button
              type="button"
              className="admin-mini-button"
              onClick={() => {
                void (async () => {
                  try {
                    const r = await setSiblingDiscountPercent(siblingPct);
                    setSettingMessage(r.ok ? t("settingSaved") : t(r.errorKey || "settingFailed"));
                    if (r.ok && student) setStudent(await loadCashStudent(student.id, year));
                  } catch {
                    setSettingMessage(t("siblingAdminOnly"));
                  }
                })();
              }}>
              {t("saveSiblingButton")}
            </button>
            <small>{t("siblingHelp")}</small>
            {settingMessage && <p role="status">{settingMessage}</p>}
          </details>}
          <label className="daily-search-label">
            {t("searchLabel")}
            <input
              ref={searchRef}
              autoFocus
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              className="admin-input daily-search"
              placeholder={t("searchPlaceholder")}
              autoComplete="off"
            />
          </label>
          {results.length > 0 && (
            <ul className="daily-results">
              {results.map((x) => (
                <li key={x.id}>
                  <button type="button" onClick={() => void choose(x.id)}>
                    {en ? x.nameEn : x.nameBn} · {en ? x.classEn : x.classBn} · {x.guardianPhone || x.studentId}
                  </button>
                </li>
              ))}
            </ul>
          )}
          {recent.length > 0 && (
            <div className="daily-chips">
              <span>{t("recentLabel")}</span>
              {recent.map((r) => (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => void choose(r.id)}>
                  {r.name}
                </button>
              ))}
            </div>
          )}
          {!student && query.trim().length < 2 && dueList && (() => {
            const classes = [...new Map(dueList.rows.map((r) => [r.classId, r.className])).entries()],
              rows = dueRows,
              owed = rows.reduce((a, r) => a + r.total, 0);
            return (
              <section className="daily-due-list" aria-labelledby="daily-due-title">
                <div className="daily-due-head">
                  <h2 id="daily-due-title">
                    {t("dueListTitle", { count: dg(rows.length) })}
                    <small> · {currency}{money(owed)}</small>
                  </h2>
                  <input
                    type="search"
                    className="admin-input daily-due-filter"
                    ref={dueFilterRef}
                    value={dueFilter}
                    onChange={(e) => setDueFilter(e.target.value)}
                    placeholder={t("dueListFilter")}
                    aria-label={t("dueListFilter")}
                    autoComplete="off"
                  />
                  {classes.length > 1 && (
                    <select
                      className="admin-input"
                      value={dueClass}
                      aria-label={t("dueListClass")}
                      onChange={(e) => setDueClass(e.target.value)}>
                      <option value="">{t("dueListAllClasses")}</option>
                      {classes.map(([id, name]) => (
                        <option key={id} value={id}>
                          {en ? name.en || name.bn : name.bn}
                        </option>
                      ))}
                    </select>
                  )}
                </div>
                <p className="daily-due-help">{t("dueListHelp")} {t("dueKeyboardHelp")}</p>
                {rows.length ? (
                  <ul ref={dueListRef}>
                    {rows.map((r,index) => (
                      <li key={r.id}>
                        <button
                          type="button"
                          data-due-student={r.id}
                          data-key-active={dueActive===index}
                          onFocus={()=>setDueActive(index)}
                          onClick={() => void choose(r.id, r.oldest.year, r.oldest.month)}>
                          <strong>{en ? r.name.en || r.name.bn : r.name.bn}</strong>
                          <span>
                            {en ? r.className.en || r.className.bn : r.className.bn} · {dg(r.studentId)}
                          </span>
                          <span>
                            {t("dueListMonths", {
                              count: dg(r.months),
                              from: `${months[r.oldest.month - 1]} ${dg(r.oldest.year)}`,
                            })}
                          </span>
                          <b>
                            {currency}
                            {money(r.total)}
                          </b>
                        </button>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="daily-due-empty">{t(dueFilter.trim() ? "dueListNoMatch" : "dueListEmpty")}</p>
                )}
                {dueList.partial && <p className="daily-due-note">{t("dueListPartial")}</p>}
              </section>
            );
          })()}
          {student && (
            <>
              <div className="daily-student">
                <strong>{student.name}</strong>
                <span>
                  {student.className} · {student.studentId}
                </span>
                <span>
                  {t("guardianPhoneLabel")}{" "}
                  {student.phone ? dg(student.phone) : t("none")}
                </span>
                <span>
                  {t("monthlyFeeLabel")} {currency}
                  {student.monthlyFee == null
                    ? "—"
                    : money(student.monthlyFee)}{" "}
                  · {t("totalDueLabel")} {currency}
                  {money(student.totalDue)}
                </span>
              </div>
              {student.status === "active" && student.activeSiblings > 0 && !receiptOpen && <>
                <button type="button" className="admin-mini-button" onClick={() => setFamilyMode(x => !x)}>{familyMode ? t("familyBack") : t("familyOpen")}</button>
                {familyMode && <FamilyCollection key={student.id} studentId={student.id} today={today.today} onSaved={() => { void todayCenterCash().then(setToday); }} />}
              </>}
              {!familyMode && <>
              <label>
                {t("yearLabel")}{" "}
                <input
                  className="admin-input daily-year"
                  inputMode="numeric"
                  value={year}
                  onChange={(e) => setYear(Number(num(e.target.value)) || 0)}
                  onBlur={() => {
                    if (student && year >= 1900 && year <= 2200)
                      void choose(student.id, year);
                  }}
                />
              </label>
              {student.status === "on_hold" && (
                <p className="admin-feedback">{t("heldNote")}</p>
              )}
              {student.nextUnpaid && student.nextUnpaid.year < student.year && !receiptOpen && (
                <div className="daily-repeat-offer" data-older-due>
                  <button type="button" className="admin-mini-button"
                    onClick={() => void choose(student.id, student.nextUnpaid!.year, student.nextUnpaid!.month)}>
                    {t("olderDueButton", {year: dg(student.nextUnpaid.year)})}
                  </button>
                  <p>{t("olderDueHelp", {month: months[student.nextUnpaid.month - 1], year: dg(student.nextUnpaid.year)})}</p>
                </div>
              )}
              {repeatOffer && !receiptOpen && (
                <div className="daily-repeat-offer" data-repeat-monthly>
                  <button type="button" className="admin-mini-button"
                    onClick={() => void choose(student.id, repeatOffer.year, undefined, true)}>
                    {t("repeatLastButton", {amount: `${currency}${money(repeatOffer.amount)}`})}
                  </button>
                  <p>{t("repeatLastHelp", {
                    month: months[repeatOffer.month - 1], year: dg(repeatOffer.year),
                    due: `${currency}${money(repeatOffer.due)}`,
                  })}</p>
                  {repeatOffer.amount !== repeatOffer.due && (
                    <p className="daily-repeat-difference" role="note">{t("repeatLastDifferent", {
                      amount: `${currency}${money(repeatOffer.amount)}`,
                      due: `${currency}${money(repeatOffer.due)}`,
                    })}</p>
                  )}
                </div>
              )}
              {student.status === "active" && student.year === advanceToday.year && !receiptOpen && (
                <div className="daily-repeat-offer" data-pay-ahead>
                  <strong>{t("payAheadTitle")}</strong>
                  <div className="center-student-actions">
                    {([2,3,6] as const).map((count,i)=>{
                      const offer=advanceOffers[i];
                      return <button key={count} type="button" className="admin-mini-button" data-pay-ahead-count={count}
                        disabled={!offer?.available} onClick={()=>{
                          if(!offer?.available)return;
                          setSelected(offer.selected);setEdit(null);setState({status:"idle"});
                        }}>{t("payAheadButton",{count:dg(count)})}</button>;
                    })}
                  </div>
                  <p className="admin-help">{t("payAheadHelp")}</p>
                  {!advanceOffers[0]?.available&&<p className="admin-help" data-pay-ahead-empty>{t("payAheadEmpty")}</p>}
                  {!!advanceOffers[2]?.available&&advanceOffers[2].available<6&&<p className="admin-help" data-pay-ahead-short>
                    {t("payAheadShort",{count:dg(advanceOffers[2].available)})}</p>}
                </div>
              )}
              <div className="daily-months">
                {student.months.map((m) => (
                  <button
                    type="button"
                    key={m.month}
                    className={`daily-month daily-${m.status.toLowerCase()} ${m.month in selected ? "chosen" : ""}`}
                    disabled={["HELD", "WAIVED", "NOT_APPLICABLE"].includes(
                      m.status,
                    )}
                    aria-pressed={m.month in selected}
                    onClick={() => toggle(m.month)}>
                    <strong>{months[m.month - 1]}</strong>
                    <small>
                      {t(COLLECTION_STATUS_LABEL_KEYS[m.status] || m.status)}
                      {m.month === oldest ? t("earlierSuffix") : ""}
                    </small>
                    {m.receipts.map((r, i) => (
                      <small key={i}>
                        #{r.receipt ? dg(r.receipt) : "—"} · {currency}
                        {money(r.amount)}
                      </small>
                    ))}
                  </button>
                ))}
              </div>
              <div className="daily-chips">
                {entries.map(([m, a]) => (
                  <span key={m} className="chip-selected">
                    {months[Number(m) - 1]} · {currency}
                    {money(Number(num(a)) || 0)}{" "}
                    {!deskMode&&<button
                      type="button"
                      onClick={() =>
                        setEdit(edit === Number(m) ? null : Number(m))
                      }>
                      {t("editAmount")}
                    </button>}
                    {(deskMode||edit === Number(m)) && (
                      <input
                        data-desk-key-input={`month:${m}`}
                        onFocus={()=>setKeypadTarget(`month:${m}`)}
                        aria-label={`${months[Number(m) - 1]} ${t("takaUnit")}`}
                        value={a}
                        inputMode="numeric"
                        onChange={(e) =>
                          setSelected((x) => ({
                            ...x,
                            [Number(m)]: e.target.value,
                          }))
                        }
                      />
                    )}
                  </span>
                ))}
              </div>
              {entries.length > 0 && (
                <p data-daily-total>
                  {same
                    ? `${money(entries.length)} ${t("monthsTimes")}${currency}${money(amounts[0])} = `
                    : t("totalEquals")}
                  {currency}
                  {money(total || 0)}
                  {discountAmount > 0 && (
                    <>
                      {" "}
                      · {t("discountWord")} {currency}
                      {money(discountAmount)} ·{" "}
                      <strong data-daily-cash>
                        {t("cashTaken")} {currency}
                        {money(cashTaken)}
                      </strong>
                    </>
                  )}
                </p>
              )}
              <form className="daily-payment-form" onSubmit={(e) => void submit(e)} noValidate>
                <div className="daily-payment-details">
                  <label>
                    {t("receiptLabel")}
                    <input
                      ref={receiptRef}
                      data-desk-key-input="receipt"
                      onFocus={()=>setKeypadTarget("receipt")}
                      className="admin-input"
                      value={receipt}
                      onChange={(e) => setReceipt(e.target.value)}
                      inputMode="numeric"
                      aria-label={t("receiptLabel")}
                    />
                  </label>
                  <label>
                    {t("dateLabel")}
                    <BanglaDate value={date} onChange={setDate} required />
                  </label>
                </div>
                <div className="daily-chips">
                  {(["admission", "exam_fee", "other"] as const).map((k, i) => (
                    <button
                      type="button"
                      key={k}
                      onClick={() =>
                        setExtraTypes((x) => ({
                          ...x,
                          [k]:
                            x[k] === undefined
                              ? ""
                              : (undefined as unknown as string),
                        }))
                      }>
                      + {t(EXTRA_FEE_LABEL_KEYS[k])}
                    </button>
                  ))}
                  <button type="button" onClick={() => setShowNote((x) => !x)}>
                    + {t("addNoteButton")}
                  </button>
                </div>
                {Object.entries(extraTypes)
                  .filter(([, v]) => v !== undefined)
                  .map(([k, v]) => (
                    <label key={k}>
                      {t(EXTRA_FEE_LABEL_KEYS[k] || k)}
                      <input
                        className="admin-input"
                        inputMode="numeric"
                        data-desk-key-input={`extra:${k}`}
                        onFocus={()=>setKeypadTarget(`extra:${k}`)}
                        value={v}
                        onChange={(e) =>
                          setExtraTypes((x) => ({ ...x, [k]: e.target.value }))
                        }
                      />
                    </label>
                  ))}
                {extraTypes.other !== undefined && (
                  <label>
                    {t("otherDescLabel")}
                    <input
                      className="admin-input"
                      value={otherLabel}
                      onChange={(e) => setOtherLabel(e.target.value)}
                    />
                  </label>
                )}
                {entries.some(
                  ([m]) =>
                    student.months[Number(m) - 1].paid >=
                    student.months[Number(m) - 1].fee,
                ) && (
                  <label>
                    <input
                      type="checkbox"
                      checked={extra}
                      onChange={(e) => {
                        setExtra(e.target.checked);
                        setShowNote(e.target.checked);
                      }}
                    />{" "}
                    {t("extraLabel")}
                  </label>
                )}
                {showNote && (
                  <label>
                    {t("noteLabel")}
                    <input
                      className="admin-input"
                      value={note}
                      onChange={(e) => setNote(e.target.value)}
                    />
                  </label>
                )}
                {/* A discount is part of taking the fee, not a separate screen: it sits where the money is typed,
        it is optional, and the cash read-out below it moves as it is typed. */}
                <label className="daily-discount">
                  {t("discountLabel")}
                  <input
                    className="admin-input"
                    inputMode="numeric"
                    value={discount}
                    data-discount
                    data-desk-key-input="discount"
                    onFocus={()=>setKeypadTarget("discount")}
                    aria-label={t("discountLabel")}
                    onChange={(e) => {
                      setDiscount(e.target.value);
                      setState({ status: "idle" });
                    }}
                  />
                  <small>{t("discountHelp")}</small>
                </label>
                {siblingHint && (
                  <p className="daily-sibling-hint" data-sibling-hint>
                    {t("siblingSuggest", { amount: `${currency}${money(siblingHint.amount)}`, percent: dg(student!.siblingPercent), siblings: dg(student!.siblings) })}{" "}
                    {siblingHint.usable ? (
                      <button type="button" className="admin-mini-button" onClick={() => { setDiscount(String(siblingHint.amount)); setState({ status: "idle" }); }}>
                        {t("siblingUse")}
                      </button>
                    ) : (
                      <small>{t("siblingTooHigh")}</small>
                    )}
                  </p>
                )}
                {state.message === "SHARED_RECEIPT_NEEDS_CONFIRMATION" && (
                  <div role="alert">
                    <strong>{t("sharedReceiptHeading")}</strong>
                    {state.conflicts?.map((x, i) => (
                      <p key={i}>
                        {x.name} · {x.date} · {currency}
                        {money(x.amount)}
                      </p>
                    ))}
                    <label>
                      {t("sharedReasonLabel")}
                      <input
                        className="admin-input"
                        value={sharedReason}
                        onChange={(e) => setSharedReason(e.target.value)}
                      />
                    </label>
                  </div>
                )}
                {state.status === "error" &&
                  state.message !== "SHARED_RECEIPT_NEEDS_CONFIRMATION" && (
                    <p role="alert" className="admin-feedback error">
                      {t(
                        COLLECTION_ERROR_MESSAGE_KEYS[state.message || ""] ||
                          "errors.saveFailed",
                      )}
                    </p>
                  )}
                {deskMode&&<div className="daily-keypad" role="group" aria-label={t("keypadLabel")} data-desk-keypad="">
                  {["1","2","3","4","5","6","7","8","9","clear","0","back"].map(key=><button type="button" key={key} onPointerDown={e=>e.preventDefault()} onClick={()=>keyPress(key)} aria-label={key==="back"?t("keypadBack"):key==="clear"?t("keypadClear"):key} data-keypad-key={key}>{key==="back"?"⌫":key==="clear"?"C":dg(key)}</button>)}
                </div>}
                <button
                  className="button daily-save"
                  disabled={busy || state.status === "ok"}>
                  {busy
                    ? t("saving")
                    : state.message === "SHARED_RECEIPT_NEEDS_CONFIRMATION"
                      ? t("saveAnyway")
                      : t("submitButton")}
                </button>
              </form>
              </>}
            </>
          )}
          {state.status === "ok" && (
            <div role="status" className="daily-success">
              <strong>
                {t("savedHeading")}
                {currency}
                {money(discountAmount > 0 ? cashTaken : total)}
              </strong>
              {discountAmount > 0 && (
                <p data-daily-discount>
                  {t("feeWord")} {currency}
                  {money(total)} · {t("discountWord")} {currency}
                  {money(discountAmount)}
                </p>
              )}
              <p>
                {t("receiptWord")}
                {dg(num(receipt))} {state.replayed ? t("replayedSuffix") : ""}
              </p>
              {state.checkCode && <p data-receipt-code>{t("checkCodeLine", { code: state.checkCode })}</p>}
              {state.batchId&&!state.replayed&&!!state.undoUntil&&undoNow<state.undoUntil&&(
                <button type="button" data-quick-undo="" disabled={undoBusy} onClick={()=>void undoLast()}>
                  {t("quickUndo",{seconds:Math.ceil((state.undoUntil-undoNow)/1000)})}
                </button>
              )}
              {undoError&&<p role="alert">{t("undoFailed")}</p>}
              <button type="button" onClick={() => window.print()}>
                {t("printButton")}
              </button>
              {student && (
                <button
                  type="button"
                  className="admin-mini-button"
                  data-sms-open=""
                  onClick={() => setSmsOpen(true)}>
                  {t("smsButton")}
                </button>
              )}
              <button type="button" onClick={()=>next()}>
                {t("nextButton")}
              </button>
            </div>
          )}
          {smsOpen && student && (
            <SendSmsDialog
              open
              onClose={() => setSmsOpen(false)}
              request={{
                source: "receipt",
                receipt: {
                  student: student.id,
                  amount: cashTaken,
                  month: `${year}-${String(entries.length ? Number(entries[0][0]) : Number(initialToday.today.slice(5, 7))).padStart(2, "0")}`,
                  receiptNo: num(receipt),
                },
              }}
              templates={sms.templates}
              institutePhone={sms.institutePhone}
              title={ts("titles.receipt")}
              defaultTemplateKey="payment_receipt"
            />
          )}
          {receiptOpen && student && (
            <div className="daily-print">
              <img src="/brand/logo.png" alt="Diction" />
              <h1>{t("printTitle")}</h1>
              <p>
                {student.name} · {student.className}
              </p>
              <p>
                {t("pageWord")}
                {dg(num(receipt))} · {dg(date)}
              </p>
              {entries.map(([m, a]) => (
                <p key={m}>
                  {months[Number(m) - 1]}: {currency}
                  {money(Number(num(a)))}
                </p>
              ))}
              {Object.entries(extraTypes)
                .filter(([, a]) => a)
                .map(([k, a]) => (
                  <p key={k}>
                    {t(EXTRA_FEE_LABEL_KEYS[k] || k)}: {currency}
                    {money(Number(num(a)))}
                  </p>
                ))}
              {discountAmount > 0 && (
                <p>
                  {t("printDiscount")}: {currency}
                  {money(discountAmount)}
                </p>
              )}
              <strong>
                {t("totalWord")}
                {currency}
                {money(total)}
              </strong>
              {discountAmount > 0 && (
                <strong>
                  {t("printCash")}
                  {currency}
                  {money(cashTaken)}
                </strong>
              )}
              {state.status === "ok" && state.checkCode && (
                <p className="daily-print-check" data-print-check>
                  {t("printCheck", { url: `${typeof window === "undefined" ? "" : window.location.host}/${en ? "en" : "bn"}/verify`, code: state.checkCode })}
                </p>
              )}
            </div>
          )}
        </div>
      </section>
      <section className="admin-panel daily-today">
        <div className="admin-panel-head">
          <h2>{t("todayHeading")}</h2>
        </div>
        <div className="admin-panel-body">
          <strong>
            {currency}
            {money(today.total)} · {money(today.count)} {t("receiptsUnit")}
          </strong>
          {today.examOnly.count > 0 && (
            <div className="daily-today-line" data-today-exam-only={today.examOnly.total}>
              <span>{t("todayExamOnly", { count: dg(today.examOnly.count), amount: `${currency}${money(today.examOnly.total)}` })}</span>
            </div>
          )}
          {today.entries.map((x) => (
            <div className="daily-today-line" key={x.id}>
              <span>
                {x.name} · #{dg(x.receipt)} · {currency}
                {money(x.amount)}
              </span>
              <button
                type="button"
                className="void-btn"
                onClick={() => void voidReceipt(x.id, x.student)}>
                {t("voidButton")}
              </button>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
