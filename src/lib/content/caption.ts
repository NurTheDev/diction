/** A caption pasted from Facebook, made fit for the website: no hashtags, and no second copy of its own title. */
export function tidyCaption(title: string, text: string) {
  const plain = text.replace(/(^|\s)#\p{L}[\p{L}\p{M}\p{N}_]*/gu, "$1").replace(/[^\S\n]+/g, " ").trim();
  const head = title.trim();
  return head && plain.startsWith(head) ? plain.slice(head.length).trim() : plain;
}
