import { z } from 'zod';
import { youtubeId } from '@/lib/video';

/** #52 · the office pastes any YouTube link; only its 11-character id is kept. */
export const parentVideoSchema = z.object({
  title: z.string().trim().min(2).max(160),
  url: z.string().trim().max(300),
  note: z.string().trim().max(300).default(''),
  order: z.coerce.number().int().min(0).max(10000).default(0),
  published: z.boolean(),
}).transform((v, ctx) => {
  const id = youtubeId(v.url);
  if (!id) { ctx.addIssue({ code: 'custom', path: ['url'], message: 'youtube' }); return z.NEVER; }
  return { title: v.title, youtubeId: id, note: v.note, order: v.order, published: v.published };
});
