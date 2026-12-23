// "Today" as a calendar date where the family lives, not in UTC. In a container
// the server clock is UTC, so new Date().toISOString() flips to tomorrow at
// 7 PM in Virginia. The forecast carries the home location's UTC offset.
export const dayAt = (offsetSeconds = 0, now = Date.now()) => new Date(now + (offsetSeconds || 0) * 1000).toISOString().slice(0, 10);

// A YYYY-MM-DD the client sent, if it looks like one.
export const isDay = (s) => typeof s === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(s);
