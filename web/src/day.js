// Today's date (YYYY-MM-DD) on this device's own calendar. Use this, not
// new Date().toISOString().slice(0, 10), which is the UTC date and flips to
// tomorrow in the evening across the US.
export const localDay = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
