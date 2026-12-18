/** A round initial beside a name in an admin list. The tone (crest navy, green, red, amber, teal) is
 *  picked from the name itself, so a person keeps the same colour on every visit. Decorative only. */
export function NameMark({ name }: { name: string }) {
  const clean = name.trim();
  const initial = Array.from(clean)[0]?.toUpperCase() || "•";
  let hash = 0;
  for (const ch of clean) hash = (hash * 31 + ch.codePointAt(0)!) >>> 0;
  return (
    <span className="name-mark" data-tone={hash % 5} aria-hidden="true">
      {initial}
    </span>
  );
}
