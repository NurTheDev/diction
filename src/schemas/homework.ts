import { z } from 'zod';

const objectId = z.string().regex(/^[a-f\d]{24}$/i);
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine((d) => !Number.isNaN(new Date(`${d}T00:00:00Z`).getTime()));

/** #13 · a homework post. The link is optional and must be a plain https address. */
export const homeworkSchema = z.object({
  classGroup: objectId,
  title: z.string().trim().min(1).max(120),
  details: z.string().trim().max(2000).default(''),
  dueDate: day,
  link: z.union([z.literal(''), z.string().trim().max(500).url().refine((u) => u.startsWith('https://'))]).default(''),
});

export const homeworkIdSchema = z.object({ id: objectId });
