import { Schema, model, models, type Model } from 'mongoose';

/**
 * Roadmap #7 · money the centre paid out: salaries, rent, bills. A financial record, so it is never
 * deleted or binned: a wrong row is voided with a reason, exactly like a payment.
 */
export const EXPENSE_CATEGORIES = ['salary', 'rent', 'utilities', 'supplies', 'marketing', 'other'] as const;
export type ExpenseCategory = (typeof EXPENSE_CATEGORIES)[number];

const expenseSchema = new Schema(
  {
    paidOn: { type: String, required: true, match: /^\d{4}-\d{2}-\d{2}$/ },
    category: { type: String, required: true, enum: EXPENSE_CATEGORIES },
    amount: { type: Number, required: true, min: 1, max: 100000000, validate: Number.isSafeInteger },
    payee: { type: String, default: '', trim: true, maxlength: 120 },
    note: { type: String, default: '', trim: true, maxlength: 500 },
    recordedBy: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    status: { type: String, enum: ['valid', 'void'], default: 'valid' },
    voidReason: { type: String, maxlength: 500 },
    voidedBy: { type: Schema.Types.ObjectId, ref: 'User' },
    voidedAt: Date,
    /** Written by paying a teacher for their classes: it is cancelled there, and never offered again as a monthly salary. */
    teacherPayment: { type: Schema.Types.ObjectId, ref: 'TeacherPayment', default: null },
  },
  { timestamps: true },
);
expenseSchema.index({ paidOn: 1, status: 1 });

export const CenterExpense: Model<any> = models.CenterExpense || model('CenterExpense', expenseSchema);
