// Browser side of Web Push: register the service worker and (un)subscribe.
import { api } from './api.js';

export const pushSupported = () =>
  typeof window !== 'undefined' && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;

export const secureContext = () => typeof window !== 'undefined' && window.isSecureContext;

function urlBase64ToUint8Array(base64) {
  const padded = (base64 + '='.repeat((4 - (base64.length % 4)) % 4)).replace(/-/g, '+').replace(/_/g, '/');
  const raw = atob(padded);
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}

export async function registration() {
  return navigator.serviceWorker.register('/sw.js');
}

export async function currentSubscription() {
  if (!pushSupported()) return null;
  const reg = await navigator.serviceWorker.getRegistration('/');
  return reg ? reg.pushManager.getSubscription() : null;
}

export async function enablePush({ place, levels, briefingTime = null, lightningMiles = null, rules = null, units, alsoPlaces = [], follow = false }) {
  const permission = await Notification.requestPermission();
  if (permission !== 'granted') throw new Error('Notifications are blocked for this site. Allow them in your browser settings, then try again.');
  const { publicKey } = await api('/api/push/key');
  const reg = await registration();
  await navigator.serviceWorker.ready;
  let sub = await reg.pushManager.getSubscription();
  if (!sub) {
    try {
      sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlBase64ToUint8Array(publicKey) });
    } catch (err) {
      throw new Error(`This browser could not sign up for notifications (${err.message}). Check that notifications are allowed for this site.`);
    }
  }
  // Follow me asks for this device's location once, right when it is turned on.
  const here = follow ? await position({ ask: true }).catch(() => null) : null;
  return api('/api/push/subscribe', { method: 'POST', body: { subscription: sub.toJSON(), place, levels, briefingTime, lightningMiles, rules, alsoPlaces, follow, here, ...(units ? { units } : {}) } });
}

export async function disablePush() {
  const sub = await currentSubscription();
  if (!sub) return;
  await api('/api/push/unsubscribe', { method: 'POST', body: { endpoint: sub.endpoint } }).catch(() => {});
  await sub.unsubscribe();
}

// Where this device is, rounded to about 1 km. With ask: false it only answers when
// location is already allowed, so opening the app never pops a permission prompt.
export async function position({ ask = false } = {}) {
  if (typeof navigator === 'undefined' || !navigator.geolocation) throw new Error('No location on this device.');
  if (!ask && navigator.permissions?.query) {
    const p = await navigator.permissions.query({ name: 'geolocation' }).catch(() => null);
    if (p && p.state !== 'granted') throw new Error('Location is not allowed.');
  }
  const pos = await new Promise((resolve, reject) => navigator.geolocation.getCurrentPosition(resolve, reject, { maximumAge: 10 * 60_000, timeout: 15_000, enableHighAccuracy: false }));
  return { lat: Math.round(pos.coords.latitude * 100) / 100, lon: Math.round(pos.coords.longitude * 100) / 100 };
}

let lastReport = 0;
// Follow me: when the app opens or comes back to the front, tell the server where
// this device is, so alerts follow it. At most every 15 minutes, and only when
// this device has follow me on and location is already allowed.
export async function reportFollowLocation(now = Date.now()) {
  if (now - lastReport < 15 * 60_000 || !pushSupported() || !secureContext()) return null;
  lastReport = now;
  try {
    const sub = await currentSubscription();
    if (!sub) return null;
    const status = await api('/api/push/status', { method: 'POST', body: { endpoint: sub.endpoint } });
    if (!status?.follow) return null;
    const here = await position();
    return await api('/api/push/location', { method: 'POST', body: { endpoint: sub.endpoint, ...here } });
  } catch {
    return null;
  }
}

export function startFollowReports() {
  if (typeof document === 'undefined') return () => {};
  const run = () => {
    if (document.visibilityState === 'visible') reportFollowLocation();
  };
  run();
  document.addEventListener('visibilitychange', run);
  return () => document.removeEventListener('visibilitychange', run);
}
