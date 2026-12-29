import { cache } from 'react';
import { SiteSettingsContent } from '@/models/PublicContent';
import { connectDB } from '@/lib/db';
import type { PolicyKey, PolicyText } from './policy-text';

/** The owner's approved text, or null: a draft is never shown to a visitor. */
export const publishedPolicy = cache(async (key: PolicyKey, locale: string): Promise<{ text: string; updated: string } | null> => {
  if (!process.env.MONGODB_URI || process.env.NODE_ENV !== 'production' && process.env.PREVIEW_WITHOUT_SERVICES === '1') return null;
  try {
    await connectDB();
    const saved = (await SiteSettingsContent.findOne({ key: 'main' }).select('policies').lean<{ policies?: Partial<Record<PolicyKey, PolicyText>> } | null>())?.policies?.[key];
    return saved?.published && saved.bn ? { text: (locale === 'en' && saved.en) || saved.bn, updated: saved.updated } : null;
  } catch { return null; }
});
