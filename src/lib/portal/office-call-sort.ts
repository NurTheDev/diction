/** The office sees promised calls in due-day order, whether visitor or enrolled parent. */
export function sortOfficeCalls<T extends {due:string;created:string}>(calls:readonly T[]):T[]{
  return [...calls].sort((a,b)=>a.due.localeCompare(b.due)||a.created.localeCompare(b.created));
}
