'use client';
import { useState } from 'react';
import { Check, Link2, MessageCircle, Share2 } from 'lucide-react';

/** Facebook, WhatsApp, or the address itself. Nothing of Facebook is loaded on the page for this. */
export function ShareLink({ url, title, labels }: { url: string; title: string; labels: { share: string; copy: string; copied: string } }) {
  const [copied, setCopied] = useState(false);
  return <span className="share-link" data-share-link>
    <a className="button button-navy" href={`https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(url)}`} target="_blank" rel="noreferrer"><Share2 size={16} aria-hidden="true" /> {labels.share}</a>
    <a className="button button-white" href={`https://wa.me/?text=${encodeURIComponent(`${title}\n${url}`)}`} target="_blank" rel="noreferrer"><MessageCircle size={16} aria-hidden="true" /> WhatsApp</a>
    <button type="button" className="button button-white" onClick={async () => { try { await navigator.clipboard.writeText(url); setCopied(true); setTimeout(() => setCopied(false), 2000); } catch { setCopied(false); } }}>{copied ? <Check size={16} aria-hidden="true" /> : <Link2 size={16} aria-hidden="true" />} {copied ? labels.copied : labels.copy}</button>
  </span>;
}
