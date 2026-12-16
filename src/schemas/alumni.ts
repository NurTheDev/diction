import { z } from 'zod';
import { safeImage } from '@/lib/safe-image';

/** #34 · An alumni entry. Publishing needs recorded consent: the rule is checked here, not only in the form. */
export const alumniSchema = z.object({
  name: z.string().trim().min(2).max(120),
  batchYear: z.coerce.number().int().min(1990).max(2100),
  nowAt: z.string().trim().max(160).default(''),
  quote: z.string().trim().max(300).default(''),
  photoUrl: z.string().trim().max(1000).refine((v) => !v || Boolean(safeImage(v))).default(''),
  consent: z.boolean(),
  published: z.boolean(),
  order: z.coerce.number().int().min(0).max(10000).default(0),
}).refine((v) => !v.published || v.consent, { path: ['published'] });
