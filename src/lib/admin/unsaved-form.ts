/** Search/filter forms are navigation tools, not unsaved records. Editorial's
 * rich-text editor has its own state-based guard because it edits outside inputs. */
export function isGuardedEditForm(form: HTMLFormElement): boolean {
  if (form.matches('.admin-filter, .editorial-form, [data-unsaved-ignore], [role="search"]') ||
      form.getAttribute('method')?.toLowerCase() === 'get' || !form.querySelector('button[type="submit"], button:not([type]), input[type="submit"]')) return false;
  return !!form.querySelector('input:not([type="hidden"]):not([type="submit"]):not([type="button"]), textarea, select');
}
