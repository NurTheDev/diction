export const POLICY_KEYS = ['privacy', 'terms'] as const;
export type PolicyKey = (typeof POLICY_KEYS)[number];
export type PolicyText = { bn: string; en: string; published: boolean; /** The day it was last changed. */ updated: string };
export type PolicyBlock = { kind: 'title' | 'text'; text: string } | { kind: 'list'; items: string[] };
export const POLICY_MAX = 12_000;

/** "## " starts a heading, "- " a list line, an empty line a new paragraph. Plain words only, so nothing typed can become markup. */
export function policyBlocks(text: string): PolicyBlock[] {
  const blocks: PolicyBlock[] = [];
  for (const line of text.split(/\r?\n/).map((one) => one.trim())) {
    const last = blocks.at(-1);
    if (!line) blocks.push({ kind: 'text', text: '' });
    else if (line.startsWith('## ')) blocks.push({ kind: 'title', text: line.slice(3) });
    else if (line.startsWith('- ')) { if (last?.kind === 'list') last.items.push(line.slice(2)); else blocks.push({ kind: 'list', items: [line.slice(2)] }); }
    else if (last?.kind === 'text' && last.text) last.text += ` ${line}`;
    else blocks.push({ kind: 'text', text: line });
  }
  return blocks.filter((block) => block.kind === 'list' || block.text);
}
