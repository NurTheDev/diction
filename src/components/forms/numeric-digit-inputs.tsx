'use client';

import {useEffect} from 'react';
import {isNumericField, normalizeNumericDigits} from '@/lib/forms/numeric-digits';

/** Translate Bangla numerals *as they enter* numeric inputs, including pastes.
 * This lives in the locale layout so public, portal and admin fields share it.
 * Native number inputs reject Bangla keypresses before `input` fires; handle
 * `beforeinput` as well as `input` for keyboards/IME that do not emit it. */
export function NumericDigitInputs() {
  useEffect(() => {
    const candidate = (target: EventTarget | null): HTMLInputElement | null =>
      target instanceof HTMLInputElement && isNumericField(target) && !target.disabled && !target.readOnly
        ? target : null;

    // The prototype setter bypasses React's value tracker, so controlled fields
    // receive a real bubbled input event and update their own state normally.
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
    const composing = new WeakMap<HTMLInputElement, string>();
    const notify = (input: HTMLInputElement) => input.dispatchEvent(new Event('input', {bubbles: true}));
    const insert = (input: HTMLInputElement, text: string) => {
      const ascii = normalizeNumericDigits(text);
      if (ascii === text) return false;
      if (input.type === 'number') {
        // Let the browser's number editor place the ASCII characters at the
        // caret. In browsers without this edit command, preserve the digits
        // (native number inputs do not expose selectionStart).
        input.focus();
        const previous = input.value;
        // Some mobile number editors report success for insertText but silently
        // reject the edit. Detect that case rather than losing the typed digit.
        let inserted = false;
        try { inserted = document.execCommand?.('insertText', false, ascii) === true; }
        catch { /* Unsupported or refused by this browser's native number editor. */ }
        if (!inserted || input.value === previous) {
          setter?.call(input, `${previous}${ascii}`);
          notify(input);
        }
      } else {
        const start = input.selectionStart ?? input.value.length;
        const end = input.selectionEnd ?? start;
        input.setRangeText(ascii, start, end, 'end');
        notify(input);
      }
      return true;
    };
    const beforeInput = (event: Event) => {
      const input = candidate(event.target);
      const edit = event as InputEvent;
      if (input && edit.data && !edit.isComposing && edit.inputType?.startsWith('insert') &&
          normalizeNumericDigits(edit.data) !== edit.data && event.cancelable) {
        event.preventDefault();
        insert(input, edit.data);
      }
    };
    const paste = (event: ClipboardEvent) => {
      const input = candidate(event.target);
      const text = event.clipboardData?.getData('text');
      if (input && text && normalizeNumericDigits(text) !== text) {
        event.preventDefault();
        insert(input, text);
      }
    };
    const inputChanged = (event: Event) => {
      if (event instanceof InputEvent && event.isComposing) return;
      const input = candidate(event.target);
      if (input && normalizeNumericDigits(input.value) !== input.value) {
        const start = input.type === 'number' ? null : input.selectionStart;
        const end = input.type === 'number' ? null : input.selectionEnd;
        setter?.call(input, normalizeNumericDigits(input.value));
        if (start !== null && end !== null) input.setSelectionRange(start, end);
        notify(input);
      }
    };
    const compositionStart = (event: CompositionEvent) => {
      const input = candidate(event.target);
      if (input?.type === 'number') composing.set(input, input.value);
    };
    const compositionEnd = (event: CompositionEvent) => {
      const input = candidate(event.target);
      const previous = input && composing.get(input);
      if (input) composing.delete(input);
      // A native number editor can discard an entire Bangla IME composition
      // before any input event fires. Reinsert only if its value never changed.
      if (input?.type === 'number' && previous !== undefined && input.value === previous &&
          event.data && normalizeNumericDigits(event.data) !== event.data) {
        insert(input, event.data);
      } else inputChanged(event);
    };
    const keydown = (event: KeyboardEvent) => {
      const input = candidate(event.target);
      if (input?.type === 'number' && /^[\u09e6-\u09ef]$/.test(event.key) && !event.ctrlKey && !event.altKey && !event.metaKey) {
        event.preventDefault();
        insert(input, event.key);
      }
    };
    document.addEventListener('keydown', keydown, true);
    document.addEventListener('compositionstart', compositionStart, true);
    document.addEventListener('beforeinput', beforeInput, true);
    document.addEventListener('paste', paste, true);
    document.addEventListener('input', inputChanged, true);
    document.addEventListener('compositionend', compositionEnd, true);
    return () => {
      document.removeEventListener('keydown', keydown, true);
      document.removeEventListener('compositionstart', compositionStart, true);
      document.removeEventListener('beforeinput', beforeInput, true);
      document.removeEventListener('paste', paste, true);
      document.removeEventListener('input', inputChanged, true);
      document.removeEventListener('compositionend', compositionEnd, true);
    };
  }, []);
  return null;
}
