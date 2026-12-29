'use client';
import { useRef } from 'react';
import { Plus } from 'lucide-react';

/** Ready sentences under a comment box. A tap adds one to what is written; the teacher still changes and saves it. */
export function ReadyComments({ name, texts, label }: { name: string; texts: string[]; label: string }) {
  const box = useRef<HTMLDetailsElement>(null);
  const add = (text: string) => {
    const field = box.current?.closest('form')?.querySelector<HTMLTextAreaElement>(`textarea[name="${name}"]`);
    if (!field) return;
    const next = field.value.trim() ? `${field.value.trim()} ${text}` : text;
    if (next.length > field.maxLength && field.maxLength > 0) return;
    field.value = next;
    field.dispatchEvent(new Event('input', { bubbles: true }));
  };
  return <details ref={box} className="ready-comments" data-ready={name}><summary>{label}</summary><div>{texts.map((text) => <button key={text} type="button" onClick={() => add(text)}><Plus size={14} aria-hidden="true" />{text}</button>)}</div></details>;
}
