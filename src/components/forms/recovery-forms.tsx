'use client';
import {useActionState,useEffect,useState} from 'react';
import {useTranslations} from 'next-intl';
import {Link} from '@/i18n/navigation';
import {requestPasswordReset,completePasswordReset,type RecoveryState} from '@/actions/recovery';
const RESEND_COOLDOWN_SECONDS = 30;

export function RequestResetForm({ locale }: { locale: 'bn' | 'en' }) {
  const t = useTranslations('recovery');
  const [state, action, pending] = useActionState(requestPasswordReset, {
    status: 'idle',
  } as RecoveryState);
  const [email, setEmail] = useState('');
  const [editing, setEditing] = useState(false);
  const [cooldown, setCooldown] = useState(0);

  useEffect(() => {
    if (state.email) setEmail(state.email);
    if (state.status === 'sent' && state.sentAt) {
      setEditing(false);
      setCooldown(RESEND_COOLDOWN_SECONDS);
    }
  }, [state]);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = window.setInterval(() => {
      setCooldown((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1000);
    return () => window.clearInterval(timer);
  }, [cooldown]);

  const targetEmail = state.email || email;

  if (state.status === 'sent' && !editing && targetEmail) {
    return (
      <div>
        <div className="notice-box" role="status">
          {t('sent')}
        </div>
        <form action={action}>
          <input type="hidden" name="locale" value={locale} />
          <input type="hidden" name="email" value={targetEmail} />
          <button
            className="button button-navy"
            type="submit"
            disabled={pending || cooldown > 0}>
            {pending
              ? t('sending')
              : cooldown > 0
                ? t('resendWait', { seconds: cooldown })
                : t('resend')}
          </button>
          <button
            className="button button-white"
            type="button"
            disabled={pending}
            onClick={() => setEditing(true)}>
            {t('changeEmail')}
          </button>
        </form>
      </div>
    );
  }

  return (
    <form action={action} onSubmit={() => setEditing(false)}>
      <input type="hidden" name="locale" value={locale} />
      <label htmlFor="reset-email">{t('email')}</label>
      <input
        id="reset-email"
        name="email"
        type="email"
        maxLength={254}
        required
        autoComplete="email"
        value={email}
        onChange={(e) => setEmail(e.target.value)}
      />
      <button className="button button-navy" disabled={pending}>
        {pending ? t('sending') : t('send')}
      </button>
      {state.status !== 'idle' && state.status !== 'sent' && (
        <p className="alert" role="alert">
          {state.status === 'unavailable'
            ? t('unavailable')
            : state.status === 'rate_limited'
              ? t('rateLimited')
              : state.status === 'invalid'
                ? t('invalidEmail')
                : t('error')}
        </p>
      )}
    </form>
  );
}
export function CompleteResetForm(){const t=useTranslations('recovery');const [link,setLink]=useState<{token:string;sequence:number}|null>(null);const [loaded,setLoaded]=useState(false);useEffect(()=>{function readFragment(){const fragment=window.location.hash;if(fragment){const token=new URLSearchParams(fragment.slice(1)).get('token')||'';setLink(previous=>({token:/^[a-f0-9]{64}$/.test(token)?token:'',sequence:(previous?.sequence??0)+1}));window.history.replaceState(window.history.state,'',window.location.pathname+window.location.search)}setLoaded(true)}readFragment();window.addEventListener('hashchange',readFragment);return()=>window.removeEventListener('hashchange',readFragment)},[]);if(!loaded)return <p role="status">{t('loading')}</p>;if(!link?.token)return <div role="alert" className="alert">{t('invalidLink')} <Link href="/forgot-password">{t('requestAgain')}</Link></div>;return <ResetFields key={link.sequence} token={link.token}/>}
function ResetFields({token}:{token:string}){const t=useTranslations('recovery');const [state,action,pending]=useActionState(completePasswordReset,{status:'idle'} as RecoveryState);if(state.status==='success')return <div role="status" className="notice-box"><p>{t('changed')}</p><Link className="text-link" href="/login">{t('backLogin')}</Link></div>;return <form action={action}><input type="hidden" name="token" value={token}/><label htmlFor="new-password">{t('newPassword')}</label><input id="new-password" name="password" type="password" required minLength={12} maxLength={72} autoComplete="new-password" aria-describedby="password-help"/><small id="password-help">{t('passwordHelp')}</small><label htmlFor="confirm-password">{t('confirm')}</label><input id="confirm-password" name="confirm" type="password" required minLength={12} maxLength={72} autoComplete="new-password"/><button className="button button-navy" disabled={pending}>{pending?t('saving'):t('save')}</button>{state.status!=='idle'&&<p className="alert" role="alert">{t(state.status==='invalid'?'invalidReset':state.status==='unavailable'?'unavailable':'error')}</p>}</form>}
