"use client";

import {
  markMessage,
  updateAdmission,
  type ActionState,
} from "@/actions/admin";
import { statuses } from "@/schemas/admin";
import { useTranslations } from "next-intl";
import { useActionState } from "react";
import { ActionFeedback } from "./action-feedback";

const initial: ActionState = { status: "idle" };

function Feedback({
  state,
  success,
}: {
  state: ActionState;
  success?: string;
}) {
  const t = useTranslations("admin");
  if (state.status === "idle") return null;
  const ok = state.status === "ok";
  return (
    <span role="status" className={`admin-feedback ${ok ? "" : "error"}`}>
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
