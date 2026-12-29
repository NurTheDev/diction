import { siteSettings } from "@/data/seed-content";
import { normalizePhone } from "@/lib/center/phone";
import { connectDB } from "@/lib/db";
import { safeImage } from "@/lib/safe-image";
import { SiteSettingsContent } from "@/models/PublicContent";
import { validSocial, validWebsite, validGoogleReviews } from "@/schemas/site-settings";
import { socialProofSchema, type SocialProof } from "@/schemas/social-proof";
import { usualCards } from "@/lib/content/home-cards";
import { DEFAULT_EXAM_DAYS, type HomeCards } from "@/lib/content/home-season";
import { homeCardsSchema } from "@/schemas/home-cards";
import { DEFAULT_THEME, safeThemeColor } from "@/schemas/theme";
import { cache } from "react";
export type PublicSettings = {
  website: string;
  googleReviews: string;
  taglineBn: string;
  phone: string;
  name: string;
  address: string;
  logoUrl: string;
  facebook: string;
  youtube: string;
  themePrimary: string;
  themeAction: string;
  proof: SocialProof | null;
  homeCards: HomeCards;
};
// i18n-scan-allow: the stored tagline's own default — site content, in the language it is written in,
// not a sentence this interface chooses.
/** The owner's own cards, else the usual ones for the dates saved before. */
export function savedCards(data?: { homeCards?: unknown; examDays?: { ssc?: string; hsc?: string } } | null): HomeCards {
  const own = homeCardsSchema.safeParse(data?.homeCards);
  return own.success ? own.data : usualCards(data?.examDays ? { ssc: data.examDays.ssc || "", hsc: data.examDays.hsc || "" } : DEFAULT_EXAM_DAYS);
}
export const getPublicSettings = cache(
  async (locale: string): Promise<PublicSettings> => {
    const lang = locale === "bn" ? "bn" : "en";
    const fallback = {
      website: "",
      googleReviews: "",
      taglineBn:
        "পড়ালেখার প্রিয় প্রাঙ্গণ" /* i18n-scan-allow: stored default tagline seeded into the database on first run, not interface text*/,
      phone: siteSettings.phone,
      name: siteSettings.name[lang],
      address: siteSettings.address[lang],
      logoUrl: siteSettings.logoUrl,
      facebook: siteSettings.social.facebook,
      youtube: siteSettings.social.youtube,
      themePrimary: DEFAULT_THEME.primary,
      themeAction: DEFAULT_THEME.action,
      proof: null,
      homeCards: usualCards(DEFAULT_EXAM_DAYS),
    };
    if (
      !process.env.MONGODB_URI ||
      !process.env.NEXTAUTH_SECRET ||
      !process.env.NEXTAUTH_URL ||
      (process.env.NODE_ENV !== "production" &&
        process.env.PREVIEW_WITHOUT_SERVICES === "1")
    )
      return fallback;
    try {
      await connectDB();
      const data = await SiteSettingsContent.findOne({ key: "main" }).lean();
      if (!data) return fallback;
      const liveProof = data.proof
        ? {
            ...data.proof,
            milestones: (data.proof.milestones || []).filter(
              (milestone: { deletedAt?: Date }) => !milestone.deletedAt,
            ),
          }
        : data.proof;
      const proof = socialProofSchema.safeParse(liveProof);
      return {
        website: data.website && validWebsite(data.website) ? data.website : "",
        googleReviews: data.googleReviews && validGoogleReviews(data.googleReviews) ? data.googleReviews : "",
        taglineBn: data.taglineBn || fallback.taglineBn,
        homeCards: savedCards(data),
        proof: proof.success && proof.data.published ? proof.data : null,
        phone: normalizePhone(data.phone || "") || fallback.phone,
        name: data.name?.[lang] || fallback.name,
        address: data.address?.[lang] || fallback.address,
        logoUrl: safeImage(data.logoUrl) || fallback.logoUrl,
        facebook: validSocial(data.social?.facebook || "", "facebook")
          ? data.social.facebook
          : fallback.facebook,
        youtube: validSocial(data.social?.youtube || "", "youtube")
          ? data.social.youtube
          : fallback.youtube,
        themePrimary: safeThemeColor(data.theme?.primary || "")
          ? data.theme.primary
          : fallback.themePrimary,
        themeAction: safeThemeColor(data.theme?.action || "")
          ? data.theme.action
          : fallback.themeAction,
      };
    } catch {
      console.error("Site settings unavailable; using bundled defaults.");
      return fallback;
    }
  },
);
