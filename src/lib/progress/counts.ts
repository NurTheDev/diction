/** The monthly evaluation page and dashboard use this same published/draft/not-started definition. */
export function progressStatusCounts<T extends {report: {published?: unknown}|null}>(students:readonly T[]){
  const published=students.filter(row=>!!row.report?.published).length;
  const draft=students.filter(row=>!!row.report&&!row.report.published).length;
  return {total:students.length,published,draft,notStarted:students.length-published-draft};
}
