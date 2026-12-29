import type { HomeCards } from "@/lib/content/home-season";
import type { PolicyKey, PolicyText } from "@/lib/content/policy-text";
import { Schema, model, models, type Model, type Types } from "mongoose";
import { addRecycleFields } from "./recycle";
export interface Localized {
  bn: string;
  en: string;
}
export interface ITeacherContent {
  slug: string;
  name: Localized;
  qualification: Localized;
  bio?: Localized;
  director: boolean;
  published: boolean;
  order: number;
  photoUrl: string;
  /** The teacher's own login. Empty: joined by name (src/lib/teachers/directory.ts). */
  user?: Types.ObjectId | null;
}
export interface IFacilityContent {
  key: string;
  kind: "facility" | "activity";
  title: Localized;
  description: Localized;
  published: boolean;
  order: number;
}
export interface IFAQContent {
  key: string;
  question: Localized;
  answer: Localized;
  published: boolean;
  order: number;
}
export interface ISiteSettingsContent {
  website?: string;
  googleReviews?: string;
  taglineBn?: string;
  /** The dates saved before the cards could be edited; read only until `homeCards` is saved. */
  examDays?: { ssc?: string; hsc?: string };
  /** The countdowns and the admission card of the front page (src/schemas/home-cards.ts checks them). */
  homeCards?: HomeCards;
  /** Privacy policy and terms of use, each with its draft state (src/lib/content/policy-text.ts). */
  policies?: Partial<Record<PolicyKey, PolicyText>>;
  phone?: string;
  proof?: {
    published: boolean;
    studentCount: number | null;
    studentMinimum: boolean;
    rating: number | null;
    ratingCount: number | null;
    milestones: {
      year: number;
      title: Localized;
      deletedAt?: Date;
      purgeAt?: Date;
    }[];
  };
  key: string;
  name: Localized;
  address: Localized;
  logoUrl: string;
  social: { youtube: string; facebook: string };
  theme: { primary: string; action: string; success: string; info: string };
}
const localized = {
  bn: { type: String, required: true, trim: true },
  en: { type: String, required: true, trim: true },
};
const teacherSchema = new Schema<ITeacherContent>(
  {
    slug: { type: String, required: true, unique: true, trim: true },
    name: localized,
    qualification: localized,
    bio: {
      bn: { type: String, default: "", trim: true, maxlength: 3000 },
      en: { type: String, default: "", trim: true, maxlength: 3000 },
    },
    director: { type: Boolean, default: false },
    published: { type: Boolean, default: true },
    order: { type: Number, default: 0 },
    photoUrl: { type: String, default: "" },
    user: { type: Schema.Types.ObjectId, ref: "User", default: null },
  },
  { timestamps: true },
);
addRecycleFields(teacherSchema);
teacherSchema.index({ published: 1, order: 1 });
const facilitySchema = new Schema<IFacilityContent>(
  {
    key: { type: String, required: true, unique: true },
    kind: { type: String, enum: ["facility", "activity"], required: true },
    title: localized,
    description: {
      bn: { type: String, default: "" },
      en: { type: String, default: "" },
    },
    published: { type: Boolean, default: true },
    order: { type: Number, default: 0 },
  },
  { timestamps: true },
);
facilitySchema.index({ kind: 1, published: 1, order: 1 });
addRecycleFields(facilitySchema);
const faqSchema = new Schema<IFAQContent>(
  {
    key: { type: String, required: true, unique: true },
    question: localized,
    answer: localized,
    published: { type: Boolean, default: true },
    order: { type: Number, default: 0 },
  },
  { timestamps: true },
);
faqSchema.index({ published: 1, order: 1 });
addRecycleFields(faqSchema);
// Milestones bin in place: a deleted milestone keeps its row for 30 days (deletedAt/purgeAt) so it
// can be restored, and the daily job removes it for good afterwards (R1 §E6, third wave).
const milestoneSchema = new Schema(
  {
    year: { type: Number, required: true, min: 1900 },
    title: localized,
    deletedAt: { type: Date },
    purgeAt: { type: Date },
  },
  { _id: false },
);
const proofSchema = new Schema(
  {
    published: { type: Boolean, default: false },
    studentCount: { type: Number, default: null, min: 1, max: 10000000 },
    studentMinimum: { type: Boolean, default: false },
    rating: { type: Number, default: null, min: 0.1, max: 5 },
    ratingCount: { type: Number, default: null, min: 1, max: 10000000 },
    milestones: { type: [milestoneSchema], default: [] },
  },
  { _id: false },
);
// i18n-scan-allow: the stored tagline's own default — site content, in the language it is written in,
// not a sentence this interface chooses.
const settingsSchema = new Schema<ISiteSettingsContent>(
  {
    website: { type: String, default: "", trim: true, maxlength: 500 },
    googleReviews: { type: String, default: "", trim: true, maxlength: 500 },
    taglineBn: {
      type: String,
      default:
        "পড়ালেখার প্রিয় প্রাঙ্গণ" /* i18n-scan-allow: stored default tagline a new document starts with, not interface text*/,
      trim: true,
      maxlength: 120,
    },
    phone: { type: String, default: "", trim: true, maxlength: 30 },
    examDays: { type: new Schema({ ssc: { type: String, default: "", maxlength: 10 }, hsc: { type: String, default: "", maxlength: 10 } }, { _id: false }), default: undefined },
    homeCards: { type: Schema.Types.Mixed, default: undefined },
    policies: { type: Schema.Types.Mixed, default: undefined },
    proof: { type: proofSchema, default: undefined },
    key: { type: String, required: true, unique: true },
    name: localized,
    address: localized,
    logoUrl: { type: String, required: true },
    social: {
      youtube: { type: String, required: true },
      facebook: { type: String, required: true },
    },
    theme: {
      primary: { type: String, required: true },
      action: { type: String, required: true },
      success: { type: String, required: true },
      info: { type: String, required: true },
    },
  },
  { timestamps: true },
);
export const TeacherContent =
  (models.Teacher as Model<ITeacherContent>) ||
  model<ITeacherContent>("Teacher", teacherSchema);
export const FacilityContent =
  (models.Facility as Model<IFacilityContent>) ||
  model<IFacilityContent>("Facility", facilitySchema);
export const FAQContent =
  (models.FAQ as Model<IFAQContent>) || model<IFAQContent>("FAQ", faqSchema);
export const SiteSettingsContent =
  (models.SiteSettings as Model<ISiteSettingsContent>) ||
  model<ISiteSettingsContent>("SiteSettings", settingsSchema);
