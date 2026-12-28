'use client';

import {usePathname} from '@/i18n/navigation';
import {useTranslations} from 'next-intl';
import {useEffect, useRef} from 'react';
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

// A form box closes before the list behind it has arrived; what was in it is already given up.
const closedBox = 'dialog[data-form-box]:not([open])';

/** No warning is painted while someone edits. Ask only on a leave attempt:
 * links, cooperating code-driven moves, and cancellable Navigation API history
 * traversals. Reload/closing a tab uses the browser's native beforeunload prompt;
 * its appearance cannot be customized. Without the Navigation API, marked
 * same-document history entries are restored before asking to leave. */
export function UnsavedFormGuard() {
  const t = useTranslations('adminWork');
  const pathname = usePathname();
  const dialog = useRef<HTMLDialogElement>(null);
  const pending = useRef<{proceed: () => void; focus: HTMLElement | null; navigationKey?: string; legacyTarget?: number} | null>(null);
  const allowNavigation = useRef(false);
  const skipNavigationKey = useRef<string | null>(null);
  const skipLegacyTarget = useRef<number | null>(null);
  const bypassUnload = useRef(false);
  const leaving = useRef(false);
  const editedField = useRef<HTMLElement | null>(null);

  useEffect(() => {
    const baselines = new Map<HTMLFormElement, Map<Field, string>>();
    const snapshot = (form: HTMLFormElement) => {
      if (!isGuardedEditForm(form)) return;
      const baseline = baselines.get(form) ?? new Map<Field, string>();
      for (const field of fields(form)) if (!baseline.has(field)) baseline.set(field, value(field));
      baselines.set(form, baseline);
    };
    const hasChanges = () => {
      // The editorial rich-text editor holds its draft in component state,
      // outside ordinary form controls; it marks the form until save succeeds.
      let changed = !!document.querySelector(`form.editorial-form[data-unsaved-dirty="true"]:not(${closedBox} *)`);
      for (const [form, baseline] of baselines) {
        if (!form.isConnected) { baselines.delete(form); continue; }
        if (form.closest(closedBox)) continue;
        if (fields(form).some(field => baseline.has(field) && baseline.get(field) !== value(field))) changed = true;
      }
      return changed;
    };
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
      editedField.current = target as HTMLElement;
      if (!baselines.has(form)) {
        // Keyboard input normally has a focusin snapshot. This also handles a
        // programmatic field change that fires input without focusing first.
        snapshot(form);
        const baseline = baselines.get(form);
        if (baseline && (target instanceof HTMLInputElement || target instanceof HTMLTextAreaElement || target instanceof HTMLSelectElement))
          baseline.set(target, initialValue(target));
      }
    };
    const saved = (event: Event) => {
      const form = event.target;
      if (!(form instanceof HTMLFormElement)) return;
      baselines.delete(form);
      snapshot(form);
    };
    // React resets many server-action forms on success. Capture their new
    // values only after the reset has finished.
    const formReset = (event: Event) => {
      const form = event.target;
      if (form instanceof HTMLFormElement) window.setTimeout(() => {
        baselines.delete(form);
        snapshot(form);
      }, 0);
    };
    const askToLeave = (proceed: () => void, focus: HTMLElement | null, traversal?: {navigationKey?: string; legacyTarget?: number}) => {
      if (dialog.current?.open) return;
      pending.current = {proceed, focus, ...traversal};
      leaving.current = false;
      dialog.current?.showModal();
    };
    const click = (event: MouseEvent) => {
      if (allowNavigation.current || event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const anchor = event.target instanceof Element ? event.target.closest('a[href]') : null;
      if (!(anchor instanceof HTMLAnchorElement) || anchor.target === '_blank' || anchor.hasAttribute('download')) return;
      const url = new URL(anchor.href, window.location.href);
      if (url.href === window.location.href || (url.origin === location.origin && url.pathname === location.pathname && url.search === location.search)) return;
      if (!hasChanges()) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      const href = anchor.href;
      askToLeave(() => {
        if (anchor.isConnected) anchor.click();
        else window.location.assign(href);
      }, anchor);
    };
    const requestNavigation = (event: Event) => {
      const request = event as CustomEvent<{proceed: () => void}>;
      if (!hasChanges() || typeof request.detail?.proceed !== 'function') return;
      event.preventDefault();
      askToLeave(request.detail.proceed, editedField.current);
    };
    // The Navigation API can cancel same-document Back/Forward *before* Next
    // changes routes. Older browsers still get the native warning for document
    // unloads; do not try to undo an already-fired popstate (which loses edits).
    type TraversalEvent = Event & {navigationType?: string; destination?: {url?: string; key?: string}};
    type NavigationHistory = {
      addEventListener: (type: string, listener: (event: Event) => void) => void;
      removeEventListener: (type: string, listener: (event: Event) => void) => void;
      traverseTo: (key: string) => {committed: Promise<unknown>; finished: Promise<unknown>};
    };
    const navigation = (window as Window & {navigation?: NavigationHistory}).navigation;
    const traverse = (event: Event) => {
      const move = event as TraversalEvent;
      if (skipNavigationKey.current && skipNavigationKey.current === move.destination?.key) {
        skipNavigationKey.current = null;
        return;
      }
      if (allowNavigation.current || move.navigationType !== 'traverse' || !event.cancelable ||
          !move.destination?.url || !move.destination.key || !hasChanges()) return;
      const destination = new URL(move.destination.url);
      if (destination.href === location.href || destination.origin !== location.origin) return;
      event.preventDefault();
      const key = move.destination.key;
      askToLeave(() => {
        // Two promises, not one; both reject when a later navigation overtakes this one.
        const result = navigation?.traverseTo(key);
        result?.committed.catch(() => {});
        result?.finished.catch(() => {});
      }, editedField.current, {navigationKey:key});
    };
    // Browsers without the Navigation API fire popstate after the URL changes.
    // Mark entries created while this admin layout is mounted so a capture-phase
    // listener can stop Next's popstate handler, step back to the current entry,
    // and only then offer the choice. Never guess a direction for old unmarked
    // entries: a wrong reversal could discard a draft or corrupt the history.
    const legacyKey = '__dictionAdminHistoryIndex';
    const legacy = !navigation?.traverseTo;
    const originalPush = history.pushState;
    const originalReplace = history.replaceState;
    let currentIndex = typeof history.state?.[legacyKey] === 'number' ? history.state[legacyKey] as number : 0;
    let restoring = false;
    let restoreTarget: number | null = null;
    if (legacy) {
      originalReplace.call(history, {...(history.state ?? {}), [legacyKey]: currentIndex}, '');
      history.pushState = function (data: unknown, unused: string, url?: string | URL | null) {
        originalPush.call(history, {...(data ?? {}), [legacyKey]: ++currentIndex}, unused, url);
      };
      history.replaceState = function (data: unknown, unused: string, url?: string | URL | null) {
        originalReplace.call(history, {...(data ?? {}), [legacyKey]: currentIndex}, unused, url);
      };
    }
    const legacyPop = (event: PopStateEvent) => {
      const target = event.state?.[legacyKey];
      if (typeof target !== 'number') return;
      if (restoring) {
        event.stopImmediatePropagation();
        restoring = false;
        const pendingTarget = restoreTarget;
        restoreTarget = null;
        if (pendingTarget !== null)
          askToLeave(() => history.go(pendingTarget - currentIndex), editedField.current, {legacyTarget:pendingTarget});
        return;
      }
      if (skipLegacyTarget.current === target) {
        skipLegacyTarget.current = null;
        currentIndex = target;
        return;
      }
      if (allowNavigation.current || !hasChanges()) { currentIndex = target; return; }
      if (target === currentIndex) return;
      event.stopImmediatePropagation();
      restoreTarget = target;
      restoring = true;
      history.go(currentIndex - target);
    };
    const beforeUnload = (event: BeforeUnloadEvent) => {
      if (bypassUnload.current || !hasChanges()) return;
      event.preventDefault();
      event.returnValue = '';
    };
    const submit = (event: Event) => {
      // A native POST is navigation initiated by Save, not an abandonment.
      // React server actions preventDefault before this document bubble handler.
      if (!event.defaultPrevented && event.target instanceof HTMLFormElement && isGuardedEditForm(event.target)) {
        bypassUnload.current = true;
        window.setTimeout(() => { bypassUnload.current = false; }, 1200);
      }
    };
    document.addEventListener('focusin', start, true);
    document.addEventListener('pointerdown', start, true);
    document.addEventListener('input', changed);
    document.addEventListener('change', changed);
    document.addEventListener('click', click, true);
    window.addEventListener('admin:request-navigation', requestNavigation);
    navigation?.addEventListener('navigate', traverse);
    if (legacy) window.addEventListener('popstate', legacyPop, true);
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
      window.removeEventListener('admin:request-navigation', requestNavigation);
      navigation?.removeEventListener('navigate', traverse);
      if (legacy) {
        window.removeEventListener('popstate', legacyPop, true);
        history.pushState = originalPush;
        history.replaceState = originalReplace;
      }
      document.removeEventListener('submit', submit);
      document.removeEventListener('reset', formReset);
      document.removeEventListener('admin:form-saved', saved);
      window.removeEventListener('beforeunload', beforeUnload);
    };
  }, [pathname]);

  const leave = () => {
    const next = pending.current;
    if (!next) return;
    leaving.current = true;
    pending.current = null;
    dialog.current?.close();
    // Only the confirmed traversal may bypass the guard. The previous 1.2s
    // blanket bypass let a newly edited form lose work on a rapid Forward.
    allowNavigation.current = true;
    skipNavigationKey.current = next.navigationKey ?? null;
    skipLegacyTarget.current = next.legacyTarget ?? null;
    bypassUnload.current = true;
    try { next.proceed(); }
    finally { queueMicrotask(() => { allowNavigation.current = false; }); }
    window.setTimeout(() => {
      skipNavigationKey.current = null;
      skipLegacyTarget.current = null;
      bypassUnload.current = false;
      leaving.current = false;
    }, 1200);
  };

  return <dialog ref={dialog} className="admin-confirm admin-unsaved-dialog" aria-labelledby="admin-unsaved-title" aria-describedby="admin-unsaved-body"
    onClose={() => {
      // The close event is asynchronous. If another leave attempt already
      // opened the dialog, this belongs to the *previous* close and must not
      // clear the new pending destination.
      if (dialog.current?.open) return;
      if (!leaving.current) {
        if (editedField.current?.isConnected) editedField.current.focus();
        else pending.current?.focus?.focus();
      }
      pending.current = null;
    }}>
    <h2 id="admin-unsaved-title">{t('unsavedTitle')}</h2>
    <p id="admin-unsaved-body">{t('unsavedBody')}</p>
    <div className="admin-confirm-actions">
      <button type="button" className="admin-mini-button" onClick={() => dialog.current?.close()}>{t('unsavedStay')}</button>
      <button type="button" className="button button-navy" onClick={leave}>{t('unsavedLeave')}</button>
    </div>
  </dialog>;
}
