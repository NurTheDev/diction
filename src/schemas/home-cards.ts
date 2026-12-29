import { z } from "zod";

const words = (max: number) => z.object({ bn: z.string().trim().max(max), en: z.string().trim().max(max) }).strict();
/** A page of this site, or another site over https. */
export const cardLink = z.string().trim().max(300).refine((value) => {
  if (!value || /^\/(?![/\\])[^\s\\]*$/.test(value)) return true;
  try { const url = new URL(value); return url.protocol === "https:" && !url.username && !url.password; } catch { return false; }
});
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine((value) => { const at = new Date(`${value}T00:00:00Z`); return !Number.isNaN(at.getTime()) && at.toISOString().slice(0, 10) === value; });
export const homeCardsSchema = z.object({
  events: z.array(z.object({ title: words(80).refine((title) => title.bn.length > 1), day, text: words(120), button: words(40), link: cardLink, on: z.boolean() }).strict()).max(12),
  admission: z.object({ show: z.enum(["auto", "on", "off"]), title: words(80), text: words(200), button: words(40), link: cardLink }).strict(),
}).strict();
