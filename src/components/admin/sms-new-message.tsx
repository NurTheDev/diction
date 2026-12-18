"use client";

/** The SMS desk offers a class send or a consent-checked list of entered numbers. Both use the same
 * server-side preview, balance, quiet-hours, idempotent send and durable batch history. */
import { formatNumber, type Digits } from "@/lib/admin/format";
import { normalizePhone } from "@/lib/center/phone";
import { MessageSquare } from "lucide-react";
import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useCallback, useState } from "react";
import type { SmsTemplateOption } from "./send-sms-dialog";
import SendSmsDialog from "./send-sms-dialog";

export default function SmsNewMessage({
  classes,
  templates,
  numberTemplates,
  institutePhone,
  en,
  digits,
}: {
  classes: { id: string; name: string }[];
  templates: SmsTemplateOption[];
  numberTemplates: SmsTemplateOption[];
  institutePhone: string;
  en: boolean;
  digits: Digits;
}) {
  const ts = useTranslations("sms");
  const router = useRouter();
  const [classGroup, setClassGroup] = useState(classes[0]?.id || "");
  const [classOpen, setClassOpen] = useState(false);
  const [numbersOpen, setNumbersOpen] = useState(false);
  const [rawNumbers, setRawNumbers] = useState("");
  const [consent, setConsent] = useState(false);
  const entered = rawNumbers.split(/[\s,;]+/).filter(Boolean);
  const normalized = entered.map(normalizePhone);
  const valid = entered.length > 0 && entered.length <= 1000 && normalized.every(Boolean);
  const numbers = [...new Set(normalized.filter((phone): phone is string => !!phone))];
  const sent = useCallback(() => router.refresh(), [router]);

  return (
    <>
      {classes.length ? (
        <>
          <div className="smp-newmsg">
            <label className="smp-field" htmlFor="sms-new-class">
              <span>{ts("newMessage.class")}</span>
              <select id="sms-new-class" name="smsClass" value={classGroup}
                onChange={(event) => setClassGroup(event.target.value)}>
                {classes.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
              </select>
            </label>
            <button type="button" className="smp-btn smp-btn-primary"
              onClick={() => setClassOpen(true)} disabled={!classGroup} data-sms-open="">
              <MessageSquare aria-hidden="true" size={15} /> {ts("newMessage.title")}
            </button>
          </div>
          <p className="smx-help">{ts("newMessage.audienceNote")}</p>
        </>
      ) : <p className="smx-help">{ts("newMessage.needClass")}</p>}

      <div className="smp-manual">
        <h3>{ts("newMessage.enteredTitle")}</h3>
        <p className="smx-help">{ts("newMessage.enteredHelp")}</p>
        <label className="smp-field">
          <span>{ts("newMessage.numbers")}</span>
          <textarea rows={5} value={rawNumbers} maxLength={16000}
            onChange={(event) => setRawNumbers(event.target.value)}
            placeholder={"01700000000\n01800000000"} />
        </label>
        <small>{ts("newMessage.count", {count: formatNumber(entered.length, digits)})}
          {entered.length && !valid ? ` · ${ts("newMessage.invalid")}` : ""}
        </small>
        <label className="smp-check">
          <input type="checkbox" checked={consent} onChange={(event) => setConsent(event.target.checked)} />
          {ts("newMessage.consent")}
        </label>
        <button className="smp-btn smp-btn-primary" type="button"
          disabled={!valid || !consent} onClick={() => setNumbersOpen(true)}>
          {ts("newMessage.review")}
        </button>
      </div>

      <SendSmsDialog open={classOpen} onClose={() => setClassOpen(false)}
        request={{source: "class", classGroup}} templates={templates}
        institutePhone={institutePhone} title={ts("titles.newMessage")}
        defaultTemplateKey="notice" en={en} onSent={sent} />
      <SendSmsDialog open={numbersOpen} onClose={() => setNumbersOpen(false)}
        request={{source: "numbers", numbers, consent}} templates={numberTemplates}
        institutePhone={institutePhone} title={ts("newMessage.enteredTitle")}
        defaultTemplateKey="notice" en={en} onSent={sent} />
    </>
  );
}
