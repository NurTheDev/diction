import { policyBlocks } from '@/lib/content/policy-text';

export function PolicyArticle({ text, updated }: { text: string; updated: string }) {
  return <article className="policy" data-policy-text>{policyBlocks(text).map((block, i) => block.kind === 'title' ? <h2 key={i}>{block.text}</h2>
    : block.kind === 'list' ? <ul key={i}>{block.items.map((item, j) => <li key={j}>{item}</li>)}</ul> : <p key={i}>{block.text}</p>)}<p><small>{updated}</small></p></article>;
}
