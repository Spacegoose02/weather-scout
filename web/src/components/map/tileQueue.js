// One line for every radar tile download on the map.
//
// A radar loop is a dozen layers (one per frame, plus Canada/Mexico), and after
// a zoom every one of them asked for all its tiles at once: a few hundred
// downloads, with the frame on screen waiting its turn behind the other ten,
// and the radar servers turning some away, which left blank squares. Here a
// few go at a time, the frame being shown goes first, tiles the map no longer
// needs (zoomed or panned away) are dropped, and a failed tile is tried again.

/**
 * A download queue. `limit` downloads run at once. Each job is
 * { run: () => Promise, priority: () => number, alive: () => boolean, cancel: () => void }:
 * higher priority goes first (read when a slot frees, so it can change while
 * the job waits), and a job that is no longer alive is cancelled, not run.
 */
export function createTileQueue(limit = 8) {
  const waiting = [];
  let active = 0;
  const pump = () => {
    while (active < limit && waiting.length) {
      let best = 0;
      let bestP = -Infinity;
      for (let i = 0; i < waiting.length; i++) {
        const p = waiting[i].priority();
        if (p > bestP) { bestP = p; best = i; }
      }
      const job = waiting.splice(best, 1)[0];
      if (!job.alive()) { job.cancel(); continue; }
      active++;
      Promise.resolve().then(job.run).catch(() => {}).finally(() => { active--; pump(); });
    }
  };
  return {
    add(job) { waiting.push(job); pump(); },
    get size() { return waiting.length + active; },
    get active() { return active; },
  };
}

/** How long to wait before trying a failed tile again: 1.5 s, then 4 s. */
export const RETRY_MS = [1500, 4000];
