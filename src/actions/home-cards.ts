"use server";
import { revalidatePath } from "next/cache";
import { siteSettings } from "@/data/seed-content";
import { requireAdmin } from "@/lib/admin/guard";
import { audit } from "@/lib/admin/helpers";
import type { HomeCards } from "@/lib/content/home-season";
import { SiteSettingsContent } from "@/models/PublicContent";
import { homeCardsSchema } from "@/schemas/home-cards";

/** The countdowns and the admission card of the front page. The page changes at once. */
export async function saveHomeCards(cards: HomeCards): Promise<{ ok: boolean; field?: string }> {
  try {
    const admin = await requireAdmin(), parsed = homeCardsSchema.safeParse(cards);
    if (!parsed.success) return { ok: false, field: parsed.error.issues[0]?.path.join(".") };
    const homeCards = { ...parsed.data, events: parsed.data.events.sort((a, b) => a.day.localeCompare(b.day)) };
    await SiteSettingsContent.init();
    await SiteSettingsContent.updateOne({ key: "main" }, { $set: { homeCards }, $setOnInsert: { key: "main", name: siteSettings.name, address: siteSettings.address, logoUrl: siteSettings.logoUrl, social: siteSettings.social, theme: siteSettings.theme } }, { upsert: true, runValidators: true });
    await audit(admin.id, "home-cards.update", "main");
    for (const locale of ["bn", "en"]) { revalidatePath(`/${locale}`); revalidatePath(`/${locale}/admin/site-settings`); }
    return { ok: true };
  } catch {
    return { ok: false };
  }
}
