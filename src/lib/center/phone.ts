/** Normalize Bangladeshi mobile input; never silently strip letters or arbitrary prefixes. */
export function normalizePhone(raw:string):string|null{const text=raw.trim().replace(/[\u09e6-\u09ef]/g,c=>String(c.charCodeAt(0)-0x09e6));if(!/^[+\d\s().-]*$/.test(text))return null;let digits=text.replace(/[\s().-]/g,'');if(digits.startsWith('+880'))digits='0'+digits.slice(4);else if(digits.startsWith('880'))digits='0'+digits.slice(3);else if(/^1[3-9]\d{8}$/.test(digits))digits='0'+digits;return /^01[3-9]\d{8}$/.test(digits)?digits:null}

/** Manual call/chat destinations only; never prefill a fee demand or initiate a send. */
export function phoneContactLinks(raw:string):{tel:string;whatsapp:string}|null{
  const phone=normalizePhone(raw);
  return phone?{tel:`tel:${phone}`,whatsapp:`https://wa.me/880${phone.slice(1)}`}:null;
}
