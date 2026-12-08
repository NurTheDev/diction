/** Notifications are best effort; the database record remains the source of truth. */
export function mailConfigured() {
  return Boolean(process.env.RESEND_API_KEY && process.env.RESEND_FROM_EMAIL);
}

export async function sendMail(to: string, subject: string, text: string) {
  if (!mailConfigured()) {
    console.error('Notification delivery skipped: RESEND_API_KEY or RESEND_FROM_EMAIL is missing.');
    return false;
  }
  try {
    const result = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${process.env.RESEND_API_KEY}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: process.env.RESEND_FROM_EMAIL,
        to: [to],
        subject,
        text,
      }),
      signal: AbortSignal.timeout(7000),
    });
    if (!result.ok) {
      const detail = await result.text().catch(() => '');
      console.error('Notification delivery failed:', result.status, detail.slice(0, 300));
    }
    return result.ok;
  } catch (error) {
    console.error(
      'Notification delivery failed:',
      error instanceof Error ? error.message : 'unknown error',
    );
    return false;
  }
}
export async function notify(reference:string,email:string|undefined,kind:'admission'|'trial'|'contact',details?:string) {const tasks:Promise<boolean>[]=[];if(email&&kind!=='contact')tasks.push(sendMail(email,'Diction Coaching Center: submission received',`Your ${kind} request was received. Your reference is ${reference}. Please keep this ID for future correspondence.${details ? `\n\n${details}` : ''}`));if(process.env.ADMIN_NOTIFICATION_EMAIL)tasks.push(sendMail(process.env.ADMIN_NOTIFICATION_EMAIL,'Diction Coaching Center: new submission',`A new ${kind} submission has been received. Reference: ${reference}. Review it in the database/admin system.`));await Promise.allSettled(tasks);}
