import { z } from 'zod';

const objectId = z.string().regex(/^[a-f\d]{24}$/i);

/** #21 · a slot a teacher opens: a Dhaka date and time, a length, and an optional place or link. */
export const meetingSlotSchema = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/),
  minutes: z.coerce.number().int().min(5).max(120).default(15),
  place: z.string().trim().max(200).default(''),
}).transform((v) => ({ startAt: new Date(`${v.date}T${v.time}:00+06:00`), minutes: v.minutes, place: v.place }))
  .refine((v) => !Number.isNaN(v.startAt.getTime()));

export const meetingIdSchema = z.object({ id: objectId });
export const meetingBookSchema = z.object({ id: objectId, student: objectId });
