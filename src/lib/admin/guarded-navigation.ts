/** Use for code-driven moves inside the admin UI. A mounted unsaved-form guard
 * can pause the move until the operator chooses; without one, navigate normally. */
export function requestAdminNavigation(proceed: () => void): void {
  const request = new CustomEvent('admin:request-navigation', {
    cancelable: true,
    detail: {proceed},
  });
  if (window.dispatchEvent(request)) proceed();
}
