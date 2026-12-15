// Notifications: Web Push (needs the server in /api) + local reminders while Bukas is open
import { social } from './social.js';
import { auth, serverCfg } from './auth.js';

const ios = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const standalone = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const supported = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
const b64 = s => { const p = '='.repeat((4 - (s.length % 4)) % 4), r = atob((s + p).replace(/-/g, '+').replace(/_/g, '/')); return Uint8Array.from(r, c => c.charCodeAt(0)); };
const idOf = async ep => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(ep)))].map(b => b.toString(16).padStart(2, '0')).join('').slice(0, 40);
const tz = () => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone; } catch { return 'UTC'; } };
const reg = () => navigator.serviceWorker?.getRegistration();

// 'on' | 'off' | 'denied' | 'ios-install' | 'unsupported' | 'local' (no push server: reminders only while open)
export async function pushState() {
  if (ios && !standalone) return 'ios-install';
  if (!('Notification' in window)) return 'unsupported';
  if (Notification.permission === 'denied') return 'denied';
  const cfg = await serverCfg();
  if (!cfg.push || !social.on || !supported()) return Notification.permission === 'granted' ? 'local' : 'off';
  const sub = await (await reg())?.pushManager.getSubscription().catch(() => null);
  return sub && Notification.permission === 'granted' ? 'on' : 'off';
}

export async function enablePush() {
  const perm = await Notification.requestPermission();
  if (perm !== 'granted') throw new Error('Notifications are blocked. Allow them in your browser or phone settings.');
  const cfg = await serverCfg();
  if (!cfg.push || !social.on || !supported()) return 'local';
  const r = await navigator.serviceWorker.ready;
  const sub = (await r.pushManager.getSubscription()) || (await r.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64(cfg.vapid) }));
  await social.savePush(await idOf(sub.endpoint), { sub: sub.toJSON(), tz: tz(), at: Date.now(), ua: navigator.userAgent.slice(0, 120) });
  return 'on';
}

export async function disablePush() {
  const sub = await (await reg())?.pushManager.getSubscription().catch(() => null);
  if (!sub) return;
  // Offline this would wait forever; switching the subscription off below is what stops the notifications
  if (social.on) await Promise.race([social.dropPush(await idOf(sub.endpoint)).catch(() => {}), new Promise(r => setTimeout(r, 3000))]);
  await sub.unsubscribe().catch(() => {});
}

// Keep this device's time zone fresh (used for the morning digest)
export async function refreshPush() {
  if ((await pushState()) !== 'on') return;
  const sub = await (await reg()).pushManager.getSubscription();
  social.savePush(await idOf(sub.endpoint), { sub: sub.toJSON(), tz: tz(), at: Date.now(), ua: navigator.userAgent.slice(0, 120) }).catch(() => {});
}

// Ask the server to push something the user just did (no-op without a push server)
export async function notify(body) {
  try {
    if (!social.on || !(await serverCfg()).push) return;
    const token = await auth.token(); if (!token) return;
    fetch('/api/notify', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token }, body: JSON.stringify(body) }).catch(() => {});
  } catch {}
}

// A notification from the page itself (reminders while open). Returns false if not allowed.
export async function localNote(title, body, tag, url = './') {
  if (!('Notification' in window) || Notification.permission !== 'granted') return false;
  try { const r = await reg(); if (r) { await r.showNotification(title, { body, tag, icon: 'icons/icon-192.png', data: { url } }); return true; } } catch {}
  try { new Notification(title, { body, tag }); return true; } catch { return false; }
}
