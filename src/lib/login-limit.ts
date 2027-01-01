import 'server-only';
import { LoginEvent } from '@/models/LoginEvent';
import { deviceHash } from './login-agent';
import { giveTryBack, takeTry } from './rate-limit';

/**
 * How many wrong sign-ins are allowed in ten minutes. Students share the centre's Wi-Fi, so the address limit
 * counts only tries that failed. The account limit holds over every address together; a device that has signed
 * in to the account before is not stopped by it, so a stranger's guesses cannot lock the owner out.
 */
export const LOGIN_LIMITS = { address: 40, accountAtAddress: 8, account: 30 } as const;

/** Count one try from this address. False: refuse before the password is looked at. */
export async function loginTry(identifier: string, ip: string): Promise<boolean> {
  return await takeTry(`login-ip:${ip}`) <= LOGIN_LIMITS.address && await takeTry(`login:${identifier}:${ip}`) <= LOGIN_LIMITS.accountAtAddress;
}
/** Count one try on the account itself, whichever of its names was typed. `account` is the user id, or the typed name when there is none. */
export async function accountTry(account: string, userId?: string, deviceId?: string): Promise<boolean> {
  if (await takeTry(`login-account:${account}`) <= LOGIN_LIMITS.account) return true;
  return !!userId && !!deviceId && !!await LoginEvent.exists({ user: userId, device: deviceHash(deviceId) });
}
/** The password was right: this try does not count against the address or the account. */
export async function loginTryOk(identifier: string, ip: string, account: string): Promise<void> {
  await Promise.all([`login-ip:${ip}`, `login:${identifier}:${ip}`, `login-account:${account}`].map(giveTryBack));
}
