// Leaflet puts a string tooltip in with innerHTML. Names in tooltips come from
// outside feeds (NWS alerts, SPC reports, NHC tracks, radar sites), so hand
// Leaflet a text node instead, and markup in a feed shows as plain text.
export function safeText(s) {
  const el = document.createElement('span');
  el.textContent = String(s ?? '');
  return el;
}
