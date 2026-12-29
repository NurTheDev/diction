/** The first letter of the name itself, not of "Md." or "Dr." before it. */
export const nameInitial = (name: string): string => { const word = name.trim().split(/\s+/).find((part) => !part.endsWith('.')) || name; return ([...word][0] || '').toUpperCase(); };
