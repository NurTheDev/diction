/* The few calls this app makes into `web-push` (the package ships no types; `@types/web-push` was not added). */
declare module 'web-push' {
  export type PushSubscriptionJSON = { endpoint: string; keys: { p256dh: string; auth: string } };
  export function setVapidDetails(subject: string, publicKey: string, privateKey: string): void;
  export function sendNotification(subscription: PushSubscriptionJSON, payload?: string, options?: { TTL?: number; urgency?: 'very-low' | 'low' | 'normal' | 'high'; topic?: string }): Promise<{ statusCode: number }>;
  const webpush: { setVapidDetails: typeof setVapidDetails; sendNotification: typeof sendNotification };
  export default webpush;
}
