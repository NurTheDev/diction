'use client';
import { useEffect, useState } from 'react';
import { Bell, BellOff } from 'lucide-react';
import { removePushSubscription, savePushSubscription } from '@/actions/push';

export type PushLabels = { title: string; help: string; turnOn: string; turnOff: string; working: string; enabled: string; denied: string; unsupported: string; failed: string };
type Phase = 'checking' | 'unsupported' | 'denied' | 'off' | 'on' | 'working' | 'failed';

const keyBytes = (base64: string) => {
  const raw = atob((base64 + '='.repeat((4 - (base64.length % 4)) % 4)).replace(/-/g, '+').replace(/_/g, '/'));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
};

/** "Notifications on this phone": asks the browser only when the person taps, never on page load. */
export function PushToggle({ publicKey, locale, labels }: { publicKey: string; locale: string; labels: PushLabels }) {
  const [phase, setPhase] = useState<Phase>('checking');
  useEffect(() => {
    if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window) || !window.isSecureContext) { setPhase('unsupported'); return; }
    if (Notification.permission === 'denied') { setPhase('denied'); return; }
    navigator.serviceWorker.getRegistration().then((reg) => reg?.pushManager.getSubscription())
      .then((sub) => setPhase(sub ? 'on' : 'off')).catch(() => setPhase('off'));
  }, []);

  async function turnOn() {
    setPhase('working');
    try {
      if ((await Notification.requestPermission()) !== 'granted') { setPhase(Notification.permission === 'denied' ? 'denied' : 'off'); return; }
      const reg = (await navigator.serviceWorker.getRegistration()) || (await navigator.serviceWorker.register('/sw.js'));
      await navigator.serviceWorker.ready;
      const sub = (await reg.pushManager.getSubscription()) || (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(publicKey) }));
      setPhase((await savePushSubscription(sub.toJSON(), locale)).ok ? 'on' : 'failed');
    } catch { setPhase('failed'); }
  }
  async function turnOff() {
    setPhase('working');
    try {
      const sub = await (await navigator.serviceWorker.getRegistration())?.pushManager.getSubscription();
      if (sub) { await removePushSubscription(sub.endpoint); await sub.unsubscribe(); }
      setPhase('off');
    } catch { setPhase('failed'); }
  }

  if (phase === 'checking') return null;
  const note = { unsupported: labels.unsupported, denied: labels.denied, on: labels.enabled, failed: labels.failed }[phase as string];
  return (
    <div className="study-entry push-entry" data-push-toggle={phase}>
      <div><strong>{labels.title}</strong><span>{labels.help}</span>{note && <span role="status" className="push-note">{note}</span>}</div>
      {phase === 'on' ? <button type="button" className="button button-navy" onClick={turnOff}><BellOff size={16} aria-hidden="true" />{labels.turnOff}</button>
        : (phase === 'off' || phase === 'failed' || phase === 'working') ? <button type="button" className="button button-navy" disabled={phase === 'working'} onClick={turnOn}><Bell size={16} aria-hidden="true" />{phase === 'working' ? labels.working : labels.turnOn}</button>
        : null}
    </div>
  );
}
