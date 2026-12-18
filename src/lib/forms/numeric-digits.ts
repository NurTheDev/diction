import {asciiDigits} from '@/lib/admin/format';

/** Only fields that ask for numbers are normalized. Names, messages and
 * Bangla-language content must keep the script the visitor typed. */
export function isNumericField(input: Pick<HTMLInputElement, 'type' | 'inputMode' | 'name'>): boolean {
  if (input.type === 'number' || input.type === 'tel' ||
      ['numeric', 'decimal', 'tel'].includes(input.inputMode)) return true;
  // Some older forms use plain text inputs for numeric values. Never touch
  // arbitrary text: class names, notes and Bangla writing may contain digits.
  return input.type === 'text' && /(?:phone|mobile|amount|fee|price|rate|count|roll|marks?|year|month|days?|duration|quantity|percentage|percent|balance|number)$/i.test(input.name);
}

export function normalizeNumericDigits(text: string): string {
  return asciiDigits(text);
}
