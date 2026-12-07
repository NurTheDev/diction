"use client";

import {
  cancelBooking,
  createSlot,
  editSlot,
  markMessage,
  toggleSlot,
  updateAdmission,
  updateCapacity,
  type ActionState,
} from "@/actions/admin";
import { statuses } from "@/schemas/admin";
import { subjectValues } from "@/schemas/intake";
import { useTranslations } from "next-intl";
import { useActionState, useEffect, useRef, useState } from "react";
import { ActionFeedback } from "./action-feedback";
import { BanglaDate } from "./bangla-date";
import { RowControls } from "./row-controls";

const initial: ActionState = { status: "idle" };

function Feedback({
  state,
  success,
  variant,
}: {
  state: ActionState;
  success?: string;
  variant?: "slot";
}) {
  const t = useTranslations("admin");
  if (state.status === "idle") return null;
  const ok = state.status === "ok";
  const className =
    variant === "slot"
      ? `sl-fb ${ok ? "sl-fb-ok" : "sl-fb-err"}`
      : `admin-feedback ${ok ? "" : "error"}`;
  return (
    <span role="status" className={className}>
      {ok
        ? success || t("saved")
        : state.status === "conflict"
          ? t("errorConflict")
          : t("failure")}
    </span>
  );
}

export function AdmissionEditor({
  id,
  status,
  notes,
}: {
  id: string;
  status: string;
  notes: string;
}) {
  const t = useTranslations("admin");
  const [state, action, pending] = useActionState(updateAdmission, initial);
  return (
    <form className="admin-edit" action={action}>
      <input type="hidden" name="id" value={id} />
      <label>
        {t("status")}
        <select className="admin-select" name="status" defaultValue={status}>
          {statuses.map((s) => (
            <option value={s} key={s}>
              {t(s)}
            </option>
          ))}
        </select>
      </label>
      <label>
        {t("notes")}
        <textarea
          className="admin-textarea"
          name="notes"
          defaultValue={notes}
          maxLength={3000}
        />
      </label>
      <button disabled={pending} className="button button-navy">
        {pending ? t("saving") : t("save")}
      </button>
      <ActionFeedback
        state={state}
        success={t("saved")}
        error={t("failure")}
        conflict={t("errorConflict")}
      />
    </form>
  );
}

export function SlotCreator() {
  const t = useTranslations("admin");
  const p = useTranslations("pages");
  const [state, action, pending] = useActionState(createSlot, initial);
  const subjects = p.raw("subjects") as string[];
  const [values, setValues] = useState({
    grade: "4",
    subject: subjectValues[0],
    capacity: "20",
    startDate: "",
    startTime: "",
    endDate: "",
    endTime: "",
  });
  const set = (name: keyof typeof values, value: string) =>
    setValues((v) => ({ ...v, [name]: value }));
  const dateField = (name: "startDate" | "endDate") => (
    <BanglaDate
      name={name}
      value={values[name]}
      required
      onChange={(v) => set(name, v)}
    />
  );

  const message =
    state.status === "ok"
      ? t("created")
      : state.status === "conflict"
        ? t("slotDuplicate")
        : state.reason === "past"
          ? t("slotPast")
          : state.reason === "order"
            ? t("slotOrder")
            : state.reason === "unavailable"
              ? t("slotUnavailable")
              : t("slotInvalid");

  return (
    <form action={action} className="sl-create">
      <section className="sl-card">
        <div className="sl-grid3">
          <label className="sl-field">
            <span className="sl-label">{t("class")}</span>
            <select
              name="grade"
              value={values.grade}
              onChange={(e) => set("grade", e.target.value)}>
              {Array.from({ length: 9 }, (_, i) => i + 4).map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </select>
          </label>
          <label className="sl-field">
            <span className="sl-label">{t("subject")}</span>
            <select
              name="subject"
              value={values.subject}
              onChange={(e) => set("subject", e.target.value)}>
              {subjectValues.map((s, i) => (
                <option key={s} value={s}>
                  {subjects[i]}
                </option>
              ))}
            </select>
          </label>
          <label className="sl-field">
            <span className="sl-label">{t("capacity")}</span>
            <input
              type="number"
              name="capacity"
              min="1"
              max="1000"
              required
              value={values.capacity}
              onChange={(e) => set("capacity", e.target.value)}
            />
          </label>
        </div>
      </section>

      <div className="sl-pair">
        <section className="sl-card" data-kind="start">
          <label className="sl-field">
            <span className="sl-label">{t("startDate")}</span>
            {dateField("startDate")}
          </label>
          <label className="sl-field">
            <span className="sl-label">{t("startTime")}</span>
            <input
              type="time"
              name="startTime"
              value={values.startTime}
              onChange={(e) => set("startTime", e.target.value)}
              required
            />
          </label>
        </section>

        <section className="sl-card" data-kind="end">
          <label className="sl-field">
            <span className="sl-label">{t("endDate")}</span>
            {dateField("endDate")}
          </label>
          <label className="sl-field">
            <span className="sl-label">{t("endTime")}</span>
            <input
              type="time"
              name="endTime"
              value={values.endTime}
              onChange={(e) => set("endTime", e.target.value)}
              required
            />
          </label>
        </section>
      </div>

      <small className="sl-hint">{t("slotInstructions")}</small>

      <div className="sl-save">
        <button
          type="submit"
          className="sl-btn"
          data-pending={pending ? "" : undefined}
          disabled={pending}>
          {pending ? t("saving") : t("create")}
        </button>
        {state.status !== "idle" && (
          <span
            role="status"
            className={`sl-msg ${state.status === "ok" ? "sl-msg-ok" : "sl-msg-err"}`}>
            {message}
          </span>
        )}
      </div>
    </form>
  );
}

export function SlotEditor({
  id,
  grade,
  subject,
  start,
  end,
  capacity,
}: {
  id: string;
  grade: string;
  subject: string;
  start: string;
  end: string;
  capacity: number;
}) {
  const t = useTranslations("admin"),
    p = useTranslations("pages");
  const [state, action, pending] = useActionState(editSlot, initial);
  const subjects = p.raw("subjects") as string[];
  return (
    <details className="sl-edit">
      <summary className="sl-edit-sum">{t("editSlot")}</summary>
      <form className="sl-edit-form" action={action}>
        <input type="hidden" name="id" value={id} />
        <p className="sl-edit-help">{t("editSlotHelp")}</p>

        <div className="sl-edit-two">
          <label className="sl-field">
            <span className="sl-label">{t("class")}</span>
            <select name="grade" defaultValue={grade}>
              {Array.from({ length: 9 }, (_, i) => i + 4).map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </select>
          </label>
          <label className="sl-field">
            <span className="sl-label">{t("subject")}</span>
            <select name="subject" defaultValue={subject}>
              {subjectValues.map((v, i) => (
                <option key={v} value={v}>
                  {subjects[i]}
                </option>
              ))}
            </select>
          </label>
        </div>

        <label className="sl-field">
          <span className="sl-label">{t("capacity")}</span>
          <input
            type="number"
            name="capacity"
            min="1"
            max="1000"
            required
            defaultValue={capacity}
          />
        </label>
        <label className="sl-field">
          <span className="sl-label">{t("startDate")}</span>
          <BanglaDate
            name="startDate"
            defaultValue={start.slice(0, 10)}
            required
          />
        </label>
        <label className="sl-field">
          <span className="sl-label">{t("startTime")}</span>
          <input
            type="time"
            name="startTime"
            defaultValue={start.slice(11, 16)}
            required
          />
        </label>
        <label className="sl-field">
          <span className="sl-label">{t("endDate")}</span>
          <BanglaDate name="endDate" defaultValue={end.slice(0, 10)} required />
        </label>
        <label className="sl-field">
          <span className="sl-label">{t("endTime")}</span>
          <input
            type="time"
            name="endTime"
            defaultValue={end.slice(11, 16)}
            required
          />
        </label>

        <button
          type="submit"
          className="sl-btn"
          data-pending={pending ? "" : undefined}
          disabled={pending}>
          {pending ? t("saving") : t("save")}
        </button>

        {state.status !== "idle" && (
          <p
            className={`sl-msg ${state.status === "ok" ? "sl-msg-ok" : "sl-msg-err"}`}
            role="status">
            {state.status === "ok"
              ? t("saved")
              : state.reason === "history"
                ? t("slotHistory")
                : state.status === "conflict"
                  ? t("slotDuplicate")
                  : state.reason === "invalid"
                    ? t("slotInvalid")
                    : t("slotUnavailable")}
          </p>
        )}
      </form>
    </details>
  );
}

export function SlotControls({
  id,
  enabled,
  capacity,
}: {
  id: string;
  enabled: boolean;
  capacity: number;
}) {
  const t = useTranslations("admin");
  const [toggleState, toggleAction, togglePending] = useActionState(
    toggleSlot,
    initial,
  );
  const [capacityState, capacityAction, capacityPending] = useActionState(
    updateCapacity,
    initial,
  );
  return (
    <div className="sl-ctl">
      <form
        action={toggleAction}
        className="sl-ctl-row"
        onSubmit={(e) => {
          if (enabled && !window.confirm(t("confirmDisable")))
            e.preventDefault();
        }}>
        <input type="hidden" name="id" value={id} />
        <input type="hidden" name="enabled" value={String(!enabled)} />
        <button
          type="submit"
          className="sl-pill"
          data-tone={enabled ? "off" : "on"}
          disabled={togglePending}>
          {enabled ? t("disable") : t("enable")}
        </button>
        <Feedback state={toggleState} variant="slot" />
      </form>

      <form action={capacityAction} className="sl-ctl-row">
        <input type="hidden" name="id" value={id} />
        <span className="sl-cap-label">{t("capacity")}</span>
        <input
          aria-label={t("capacity")}
          className="sl-num"
          name="capacity"
          type="number"
          min="1"
          max="1000"
          defaultValue={capacity}
        />
        <button type="submit" className="sl-pill" disabled={capacityPending}>
          {t("save")}
        </button>
        <Feedback state={capacityState} variant="slot" />
      </form>
    </div>
  );
}

/**
 * One compact More menu per slot row: booking toggle + capacity, schedule editor, and (separated at
 * the bottom) role-gated Archive / Delete. Closes on outside pointerdown or Escape, but stays open
 * while a Delete confirmation dialog inside it is modal.
 */
export function SlotRowActions({
  id,
  grade,
  subject,
  start,
  end,
  capacity,
  enabled,
  name,
  canDelete,
  canArchive,
}: {
  id: string;
  grade: string;
  subject: string;
  start: string;
  end: string;
  capacity: number;
  enabled: boolean;
  name: string;
  canDelete: boolean;
  canArchive: boolean;
}) {
  const t = useTranslations("admin"),
    nav = useTranslations("nav");
  const menu = useRef<HTMLDetailsElement>(null);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (!open) return;
    const dialogOpen = () => !!menu.current?.querySelector("dialog[open]");
    const onPointer = (event: PointerEvent) => {
      if (dialogOpen()) return;
      if (menu.current && !menu.current.contains(event.target as Node)) {
        menu.current.open = false;
      }
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape" || dialogOpen()) return;
      if (menu.current?.open) {
        menu.current.open = false;
        menu.current.querySelector("summary")?.focus();
      }
    };
    document.addEventListener("pointerdown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <details
      ref={menu}
      className="sl-more"
      data-slot-more={id}
      onToggle={(event) => setOpen(event.currentTarget.open)}>
      <summary className="sl-more-sum">
        <span>{nav("more")}</span>
      </summary>
      <div className="sl-more-body" role="group" aria-label={t("slotManage")}>
        <div className="sl-more-section">
          <p className="sl-more-label">{t("slotBookingControls")}</p>
          <SlotControls id={id} enabled={enabled} capacity={capacity} />
        </div>
        <div className="sl-more-section">
          <SlotEditor
            id={id}
            grade={grade}
            subject={subject}
            start={start}
            end={end}
            capacity={capacity}
          />
        </div>
        {(canArchive || canDelete) && (
          <div className="sl-more-section sl-more-danger">
            <p className="sl-more-label">{t("slotDangerZone")}</p>
            <RowControls
              kind="slot"
              id={id}
              name={name}
              canDelete={canDelete}
              canArchive={canArchive}
              mode="inline"
              onDone={() => {
                if (menu.current) menu.current.open = false;
              }}
            />
          </div>
        )}
      </div>
    </details>
  );
}

export function CancelBooking({
  id,
  compact = false,
}: {
  id: string;
  compact?: boolean;
}) {
  const t = useTranslations("admin"),
    r = useTranslations("adminRedesign");
  const [state, action, pending] = useActionState(cancelBooking, initial);
  const dialog = useRef<HTMLDialogElement>(null),
    trigger = useRef<HTMLButtonElement>(null);
  return (
    <form action={action}>
      <input type="hidden" name="id" value={id} />
      <button
        type="button"
        ref={trigger}
        disabled={pending}
        className="admin-mini-button"
        onClick={() => dialog.current?.showModal()}>
        {compact ? r("cancelShort") : t("cancelBooking")}
      </button>
      <dialog
        ref={dialog}
        className="admin-confirm"
        aria-label={t("cancelConfirm")}
        onClose={() => trigger.current?.focus()}>
        <p>{t("cancelConfirm")}</p>
        <div className="admin-confirm-actions">
          <button
            type="button"
            className="admin-mini-button"
            onClick={() => dialog.current?.close()}>
            {t("cancel")}
          </button>
          <button
            type="submit"
            className="button admin-danger"
            onClick={() => dialog.current?.close()}>
            {t("cancelBooking")}
          </button>
        </div>
      </dialog>
      <Feedback state={state} />
    </form>
  );
}

export function MessageToggle({ id, read }: { id: string; read: boolean }) {
  const t = useTranslations("admin");
  const [state, action, pending] = useActionState(markMessage, initial);
  return (
    <form action={action}>
      <input type="hidden" name="id" value={id} />
      <input type="hidden" name="enabled" value={String(!read)} />
      <button disabled={pending} className="admin-mini-button">
        {read ? t("markUnread") : t("markRead")}
      </button>{" "}
      <Feedback state={state} />
    </form>
  );
}
