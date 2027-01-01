"use client";
import { useActionState, useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import {ClassSelect} from '@/components/admin/class-select';
import type {Digits} from '@/lib/admin/format';
import {LeadTaps,NO_TAPS} from '@/components/admin/leads/lead-taps';
import {SuggestInput} from '@/components/admin/suggest-input';
import {SCHOOLS} from '@/lib/suggest/reference-lists';
import {loadSavedNames} from '@/components/admin/saved-name-loader';
import { selfCheckIn, type CheckInState } from "@/actions/lead-check-in";

/** Staff-facing quick entry: the admin shell stays visible; the form resets after a save. */
export function SelfCheckIn({digits,language}:{digits:Digits;language:'bn'|'en'}) {
  const t = useTranslations("leads.checkIn");
  const [state, action, pending] = useActionState<CheckInState, FormData>(selfCheckIn, { status: "idle", message: "", seq: 0 });
  const [classLabel, setClassLabel] = useState("");
  const [taps, setTaps] = useState(NO_TAPS);
  const [saved, setSaved] = useState(0);
  const form = useRef<HTMLFormElement>(null);
  const done = state.status === "new" || state.status === "again";
  useEffect(() => {
    if (!done) return;
    form.current?.reset();
    setClassLabel("");
    setTaps(NO_TAPS);
    setSaved(count => count + 1);
    const timer = window.setTimeout(() => form.current?.querySelector<HTMLInputElement>("input")?.focus(), 4000);
    return () => window.clearTimeout(timer);
  }, [done, state.seq]);
  return (
    <form ref={form} action={action} className="check-in" data-check-in>
      {state.message && (
        <p className={`check-in-note ${done ? "is-ok" : "is-error"}`} role={done ? "status" : "alert"} key={state.seq}>
          {state.message}
        </p>
      )}
      <label>{t("phone")}<input name="phone" required inputMode="tel" maxLength={40} autoComplete="off" /></label>
      <label>{t("studentName")}<input name="studentName" required maxLength={120} autoComplete="off" /></label>
      <label>{t("classLabel")}<ClassSelect key={saved} value={classLabel} onChange={setClassLabel} digits={digits} language={language}/></label>
      <label>{t("school")}<SuggestInput items={SCHOOLS} loadSaved={()=>loadSavedNames('school')} name="school" maxLength={160}/></label>
      <LeadTaps classLabel={classLabel} value={taps} onChange={setTaps}/>
      <label>{t("guardianName")}<input name="guardianName" maxLength={120} autoComplete="off" /></label>
      <label>{t("interestedIn")}<input name="interestedIn" maxLength={200} autoComplete="off" /></label>
      <label>{t("referredBy")}<input name="referredBy" maxLength={40} autoComplete="off" /></label>
      <button type="submit" className="button button-navy" disabled={pending}>{pending ? t("saving") : t("submit")}</button>
    </form>
  );
}
