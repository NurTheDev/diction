'use client';
/** Browser printing is deliberately user-initiated; never triggers on page load. */
export function PrintProgressButton({label}:{label:string}) {
  return <button type="button" className="admin-mini-button progress-print-actions" onClick={() => window.print()}>{label}</button>;
}
