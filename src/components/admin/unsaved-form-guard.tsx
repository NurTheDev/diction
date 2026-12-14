'use client';

import {usePathname} from '@/i18n/navigation';
import {useTranslations} from 'next-intl';
import {useEffect, useState} from 'react';
import {isGuardedEditForm} from '@/lib/admin/unsaved-form';

type Field = HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement;
const fields = (form: HTMLFormElement): Field[] => Array.from(
  form.querySelectorAll<Field>('input, textarea, select'),
).filter(field => !field.disabled && !(field instanceof HTMLInputElement &&
  ['hidden','button','submit','reset'].includes(field.type)));
function value(field: Field): string {
  if (field instanceof HTMLInputElement && field.type === 'file') return Array.from(field.files ?? []).map(file => `${file.name}:${file.size}:${file.lastModified}`).join('|');
  if (field instanceof HTMLInputElement && ['checkbox','radio'].includes(field.type)) return String(field.checked);
  return field.value;
}
function initialValue(field: Field): string {
  if (field instanceof HTMLInputElement && field.type === 'file') return '';
  if (field instanceof HTMLInputElement && ['checkbox','radio'].includes(field.type)) return String(field.defaultChecked);
  if (field instanceof HTMLSelectElement) return Array.from(field.options).find(option => option.defaultSelected)?.value ?? field.options[0]?.value ?? '';
  return field.defaultValue;
}

/** Guard actual edit forms (not searches/filters). Anchors are intercepted before
 * Next's click handler; refresh/close uses the browser's native beforeunload prompt.
 * A failed save does not clear the baseline. Successful action forms can dispatch
 * `admin:form-saved` on the form after the server confirms the write. */
export function UnsavedFormGuard() {
  const message = useTranslations('adminWork')('unsaved');
  const pathname = usePathname();
  const [dirty, setDirty] = useState(false);
  useEffect(() => {
    setDirty(false);
    const baselines = new Map<HTMLFormElement, Map<Field, string>>();
    let bypassUnload = false;
    const snapshot = (form: HTMLFormElement) => {
      if (!isGuardedEditForm(form)) return;
      const baseline = baselines.get(form) ?? new Map<Field, string>();
      for (const field of fields(form)) if (!baseline.has(field)) baseline.set(field, value(field));
      baselines.set(form, baseline);
    };
    const hasChanges = () => {
      let changed = false;
      for (const [form, baseline] of baselines) {
        if (!form.isConnected) { baselines.delete(form); continue; }
        if (fields(form).some(field => baseline.has(field) && baseline.get(field) !== value(field))) changed = true;
      }
      return changed;
    };
    const update = () => setDirty(hasChanges());
    const start = (event: Event) => {
      const target = event.target;
      if (!(target instanceof Element)) return;
      const form = target.closest('form');
      if (form instanceof HTMLFormElement) snapshot(form);
    };
    const changed = (event: Event) => {
      const target = event.target;
      if (!(target instanceof Element)) return;
      const form = target.closest('form');
      if (!(form instanceof HTMLFormElement) || !isGuardedEditForm(form)) return;
      if (!baselines.has(form)) {
        // Keyboard input normally has a focusin snapshot. This also handles a
        // programmatic field change that fires input without focusing first.
        snapshot(form);
        const baseline = baselines.get(form);
        if (baseline && (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement || target instanceof HTMLSelectElement))
          baseline.set(target, initialValue(target));
      }
      update();
    };
    const saved = (event: Event) => {
      const form = event.target;
      if (!(form instanceof HTMLFormElement)) return;
      baselines.delete(form);
      snapshot(form);
      update();
    };
    // A native reset (including React's reset after a successful server action)
    // establishes a new clean baseline after the browser resets the controls.
    const formReset = (event: Event) => {
      const form = event.target;
      if (form instanceof HTMLFormElement) window.setTimeout(() => {
        baselines.delete(form);
        snapshot(form);
        update();
      }, 0);
    };
    const click = (event: MouseEvent) => {
      if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const anchor = event.target instanceof Element ? event.target.closest('a[href]') : null;
      if (!(anchor instanceof HTMLAnchorElement) || anchor.target === '_blank' || anchor.hasAttribute('download')) return;
      const url = new URL(anchor.href, window.location.href);
      if (url.href === window.location.href || (url.origin === location.origin && url.pathname === location.pathname && url.search === location.search)) return;
      if (!hasChanges()) return;
      if (!window.confirm(message)) { event.preventDefault(); event.stopImmediatePropagation(); return; }
      bypassUnload = true;
      window.setTimeout(() => { bypassUnload = false; }, 1200);
    };
    const beforeUnload = (event: BeforeUnloadEvent) => {
      if (bypassUnload || !hasChanges()) return;
      event.preventDefault();
      event.returnValue = '';
    };
    const submit = (event: Event) => {
      // A native POST is navigation initiated by Save, not an abandonment.
      // React server actions preventDefault before this document bubble handler.
      if (!event.defaultPrevented && event.target instanceof HTMLFormElement && isGuardedEditForm(event.target)) {
        bypassUnload = true;
        window.setTimeout(() => { bypassUnload = false; }, 1200);
      }
    };
    document.addEventListener('focusin', start, true);
    document.addEventListener('pointerdown', start, true);
    document.addEventListener('input', changed);
    document.addEventListener('change', changed);
    document.addEventListener('click', click, true);
    document.addEventListener('submit', submit);
    document.addEventListener('reset', formReset);
    document.addEventListener('admin:form-saved', saved);
    window.addEventListener('beforeunload', beforeUnload);
    return () => {
      document.removeEventListener('focusin', start, true);
      document.removeEventListener('pointerdown', start, true);
      document.removeEventListener('input', changed);
      document.removeEventListener('change', changed);
      document.removeEventListener('click', click, true);
      document.removeEventListener('submit', submit);
      document.removeEventListener('reset', formReset);
      document.removeEventListener('admin:form-saved', saved);
      window.removeEventListener('beforeunload', beforeUnload);
    };
  }, [pathname, message]);
  return dirty ? <p className="admin-unsaved-warning" role="status">{message}</p> : null;
}
