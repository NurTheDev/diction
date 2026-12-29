'use server';
import { revalidatePath } from 'next/cache';
import { siteSettings } from '@/data/seed-content';
import { requireAdmin } from '@/lib/admin/guard';
import { audit } from '@/lib/admin/helpers';
import { dhakaDay } from '@/lib/admin/today';
import { POLICY_KEYS, POLICY_MAX, type PolicyKey } from '@/lib/content/policy-text';
import { SiteSettingsContent } from '@/models/PublicContent';

/** Saves the text; visitors see it only while `published` is on. */
export async function savePolicy(key: PolicyKey, input: { bn: string; en: string; published: boolean }): Promise<boolean> {
  try {
    const admin = await requireAdmin(), bn = String(input.bn || '').trim(), en = String(input.en || '').trim();
    if (!POLICY_KEYS.includes(key) || bn.length < 20 || bn.length > POLICY_MAX || en.length > POLICY_MAX) return false;
    await SiteSettingsContent.init();
    await SiteSettingsContent.updateOne({ key: 'main' }, { $set: { [`policies.${key}`]: { bn, en, published: input.published === true, updated: dhakaDay() } },
      $setOnInsert: { key: 'main', name: siteSettings.name, address: siteSettings.address, logoUrl: siteSettings.logoUrl, social: siteSettings.social, theme: siteSettings.theme } }, { upsert: true, runValidators: true });
    await audit(admin.id, 'site-policy.update', key);
    for (const locale of ['bn', 'en']) { revalidatePath(`/${locale}/${key}`); revalidatePath(`/${locale}/admin/site-settings`); }
    return true;
  } catch { return false; }
}
