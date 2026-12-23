import { useEffect, useState } from 'react';
import { api } from '../../api.js';

// Live storm chaser streams from the server, refreshed every 5 minutes while on.
// The app keeps one of these running so the "chasers are live" strip, the Learn
// badge and the Live chasers page all share one feed. A hidden tab skips its
// refresh and catches up when it comes back.
export function useLiveChasers({ kid, enabled = true }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => {
    if (!enabled) return undefined;
    let stop = false;
    let last = 0;
    const load = () => {
      if (document.visibilityState === 'hidden' || Date.now() - last < 60_000) return;
      last = Date.now();
      api(`/api/chasers/live?kid=${kid ? 1 : 0}`)
        .then((d) => { if (!stop) { setData(d); setError(''); } })
        .catch((e) => { if (!stop) setError(e.message); });
    };
    load();
    const id = setInterval(load, 5 * 60_000);
    document.addEventListener('visibilitychange', load);
    return () => { stop = true; clearInterval(id); document.removeEventListener('visibilitychange', load); };
  }, [kid, enabled]);
  return { data, error };
}
