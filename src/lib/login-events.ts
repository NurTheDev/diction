import 'server-only';
import { LoginEvent } from '@/models/LoginEvent';
import bn from '@/messages/bn.json';
import en from '@/messages/en.json';
import { describeAgent, deviceHash, ipPrefix } from './login-agent';
import { pushToUsers } from './push/send';

/**
 * Record a successful sign-in, and if this account has signed in before but never on this device, tell the
 * account holder by free push ("was this you?"). Never blocks or fails the sign-in.
 */
export async function recordSignIn(input: { userId: string; deviceId: string; userAgent: string; ip: string; now?: Date }): Promise<{ newDevice: boolean }> {
  try {
    const device = deviceHash(input.deviceId), agent = describeAgent(input.userAgent);
    const [seenBefore, seenHere] = await Promise.all([
      LoginEvent.exists({ user: input.userId }),
      LoginEvent.exists({ user: input.userId, device }),
    ]);
    await LoginEvent.create({ user: input.userId, at: input.now || new Date(), device, agent, ipPrefix: ipPrefix(input.ip) });
    const newDevice = !!seenBefore && !seenHere;
    if (newDevice)
      await pushToUsers([input.userId], (locale) => {
        const text = (locale === 'en' ? en : bn).signIns;
        return { title: text.newDeviceTitle, body: text.newDeviceBody.replace('{agent}', agent), url: `/${locale}/account/security`, tag: 'new-sign-in' };
      });
    return { newDevice };
  } catch (error) {
    console.error('[auth] sign-in record failed:', (error as Error).message);
    return { newDevice: false };
  }
}
