import { z } from 'zod';
import { EXPENSE_CATEGORIES } from '@/models/CenterExpense';

const bnDigits = (value: unknown) => String(value ?? '').trim().replace(/[\u09e6-\u09ef]/g, (c) => String(c.charCodeAt(0) - 0x09e6));

export const expenseSchema = z.object({
  paidOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine((d) => !Number.isNaN(new Date(`${d}T00:00:00Z`).getTime())),
  category: z.enum(EXPENSE_CATEGORIES),
  amount: z.preprocess(bnDigits, z.string().regex(/^\d+$/).transform(Number)).pipe(z.number().int().min(1).max(100000000)),
  payee: z.string().trim().max(120).default(''),
  note: z.string().trim().max(500).default(''),
});

export const voidExpenseSchema = z.object({
  id: z.string().regex(/^[a-f\d]{24}$/i),
  reason: z.string().trim().min(1).max(500),
});
