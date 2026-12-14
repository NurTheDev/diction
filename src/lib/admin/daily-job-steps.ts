/** Run independent daily jobs to completion without hiding partial success.
 * Reports only step names to callers; detailed errors go to the server log. */
export async function runDailySteps<T extends Record<string, () => Promise<unknown>>>(
  tasks: T,
  reportFailure: (name: keyof T, error: unknown) => void = (name, error) =>
    console.error(`Daily job: ${String(name)} failed.`, error),
): Promise<{
  results: {[K in keyof T]: Awaited<ReturnType<T[K]>> | null};
  failures: (keyof T)[];
}> {
  const names = Object.keys(tasks) as (keyof T)[];
  const settled = await Promise.allSettled(names.map(name => Promise.resolve().then(() => tasks[name]())));
  const results = {} as {[K in keyof T]: Awaited<ReturnType<T[K]>> | null};
  const failures: (keyof T)[] = [];
  settled.forEach((result, index) => {
    const name = names[index];
    if (result.status === 'fulfilled') {
      results[name] = result.value as Awaited<ReturnType<T[typeof name]>>;
    } else {
      results[name] = null;
      failures.push(name);
      reportFailure(name, result.reason);
    }
  });
  return {results, failures};
}
