'use client';
import { useState, useTransition } from 'react';
import { useTranslations } from 'next-intl';
import { Check, MessageCircle, RotateCcw } from 'lucide-react';
import { answerVoice, closeVoice, sendVoice } from '@/actions/family-voice';
import { useRouter } from '@/i18n/navigation';
import { VOICE_KINDS, type VoiceKind } from '@/lib/family/voice-kinds';

export function VoiceForm() {
  const t = useTranslations('familyVoice'), router = useRouter();
  const [kind, setKind] = useState<VoiceKind>('suggestion'), [text, setText] = useState(''), [hidden, setHidden] = useState(false), [answer, setAnswer] = useState<'sent' | 'failed' | ''>(''), [busy, start] = useTransition();
  return <form className="leave-form" data-voice-form onSubmit={(event) => { event.preventDefault(); start(async () => {
    const ok = await sendVoice({ kind, text, hidden }).catch(() => false);
    setAnswer(ok ? 'sent' : 'failed'); if (ok) { setText(''); router.refresh(); } }); }}>
    <div className="leave-chips" role="group" aria-label={t('kindLabel')}>{VOICE_KINDS.map((key) => <button key={key} type="button" aria-pressed={kind === key} onClick={() => setKind(key)} data-voice-kind={key}>{t(`kind.${key}`)}</button>)}</div>
    <label>{t('text')}<textarea className="admin-input" rows={5} minLength={5} maxLength={1500} required value={text} onChange={(event) => { setText(event.target.value); setAnswer(''); }} /></label>
    <label className="voice-hidden"><input type="checkbox" checked={hidden} onChange={(event) => setHidden(event.target.checked)} /><span>{t('hidden')}<small>{t('hiddenHelp')}</small></span></label>
    <div className="leave-chips"><button type="submit" className="button button-navy" disabled={busy || text.trim().length < 5}>{t('send')}</button></div>
    {answer && <p role="status" className={answer === 'sent' ? 'leave-ok' : 'leave-bad'}>{answer === 'sent' && <Check size={16} aria-hidden="true" />}{t(answer)}</p>}
  </form>;
}

export function VoiceAnswer({ id, canReply, reply, done, chat }: { id: string; canReply: boolean; reply: string; done: boolean; chat: string }) {
  const t = useTranslations('familyVoice'), router = useRouter(), [text, setText] = useState(''), [failed, setFailed] = useState(false), [busy, start] = useTransition();
  const run = (work: () => Promise<boolean>) => start(async () => { const ok = await work().catch(() => false); setFailed(!ok); if (ok) { setText(''); router.refresh(); } });
  return <div className="voice-answer">
    {reply ? <p><strong>{t('yourReply')}</strong> {reply}</p> : canReply ? <form onSubmit={(event) => { event.preventDefault(); run(() => answerVoice(id, text)); }}>
      <label>{t('replyLabel')}<textarea className="admin-input" rows={2} maxLength={1000} value={text} onChange={(event) => setText(event.target.value)} /></label>
      <button className="button button-navy" disabled={busy || !text.trim()} data-voice-reply>{t('reply')}</button></form> : <p className="admin-help">{t('noName')}</p>}
    <div className="leave-chips">{chat && <a className="admin-mini-button" href={chat} target="_blank" rel="noreferrer"><MessageCircle size={16} aria-hidden="true" />WhatsApp</a>}
      <button type="button" className="admin-mini-button" disabled={busy} onClick={() => run(() => closeVoice(id, !done))} data-voice-done>{done ? <RotateCcw size={16} aria-hidden="true" /> : <Check size={16} aria-hidden="true" />}{t(done ? 'reopen' : 'close')}</button></div>
    {failed && <p className="leave-bad" role="alert">{t('failed')}</p>}
  </div>;
}
