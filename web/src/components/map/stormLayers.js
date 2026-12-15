// Storm tracks (NEXRAD storm cells with their next hour of travel) and the
// rain / snow / mix / ice layer for the Radar & Cams map. In the US the rain
// and snow come from the radars themselves (MRMS precipitation flag, shaded by
// reflectivity); the model adds the mix and freezing rain the radars can't
// tell apart. Elsewhere the model tints all four.
import { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import { api } from '../../api.js';
import { CELL_LEVELS, PTYPES, PTYPE_FROM_CODE, compassWord, ptypeInfo, warningText } from '../../../../shared/stormcells.js';
import { GRADE_COLORS, powerStars } from '../../../../shared/stormcard.js';

export const CELL_MIN_ZOOM = 5;
export const PTYPE_MIN_ZOOM = 4;

const el = (tag, text, className) => Object.assign(document.createElement(tag), { textContent: text ?? '', ...(className ? { className } : {}) });

// A storm under a warning gets a ring in the warning's NWS color.
const HEX = /^#[0-9a-f]{3,8}$/i;
const cellIcon = (c) => L.divIcon({
  className: `cell-pin ${c.level}${c.warnings?.length ? ' warned' : ''}`,
  html: `<span style="background:${CELL_LEVELS[c.level].color}${c.warnings?.length && HEX.test(c.warnings[0].color || '') ? `;box-shadow:0 0 0 3px ${c.warnings[0].color}` : ''}"></span>`,
  iconSize: [16, 16],
  iconAnchor: [8, 8],
});

function cellPopup(c, { kid = false, onCard = null } = {}) {
  const div = el('div', '', 'buoy-popup');
  const lvl = CELL_LEVELS[c.level];
  div.append(el('strong', `⛈️ ${lvl.label}`));
  for (const w of c.warnings || []) div.append(warningEl(w));
  const row = (k, v) => { const r = el('div', '', 'buoy-row'); r.append(el('span', k), el('b', v)); div.append(r); };
  if (c.heading != null) row('Moving', `${compassWord(c.heading)} at ${c.mph} mph`);
  if (c.dbz != null) row('Core', `${c.dbz} dBZ`);
  if (c.top != null) row('Tops', `${c.top},000 ft`);
  if (c.hailIn) row('Hail', `up to ${c.hailIn} in`);
  else if (c.posh != null && c.posh > 0) row('Severe hail', `${c.posh}% chance`);
  if (c.tvs || c.meso) div.append(el('p', c.tvs ? 'Tornado vortex signature: strong rotation close to the ground.' : 'Mesocyclone: the storm is rotating.', 'storm-kid'));
  div.append(el('div', `Radar ${c.radar || ''}${c.t ? ` · ${new Date(c.t).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}` : ''}${c.track.length ? ' · dots every 15 min' : ''}`, 'cam-meta'));
  const btn = el('button', '📋 Storm report card', 'link card-btn');
  btn.type = 'button';
  btn.addEventListener('click', () => {
    btn.disabled = true;
    btn.textContent = 'Loading report card…';
    api(`/api/cells/${encodeURIComponent(c.id)}/card`)
      .then((card) => (onCard ? onCard(reportCardEl(card, { kid })) : div.replaceChildren(reportCardEl(card, { kid }))))
      .catch((e) => { btn.textContent = e.message || 'Report card unavailable'; });
  });
  div.append(btn);
  return div;
}

const untilText = (iso) => (iso ? ` until ${new Date(iso).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}` : '');
function warningEl(w) {
  const p = el('p', `${/tornado/i.test(w.event) ? '🌪️' : /flood/i.test(w.event) ? '🌊' : '⚠️'} ${warningText(w)}${untilText(w.ends)}`, 'storm-warning');
  if (HEX.test(w.color || '')) p.style.borderLeftColor = w.color;
  return p;
}

// A storm report card as plain DOM, for the map popup. Text only through
// textContent, so nothing from a feed can inject markup.
export function reportCardEl(card, { kid = false } = {}) {
  const div = el('div', '', 'report-card');
  const head = el('div', '', 'report-card-head');
  head.append(el('strong', `📋 ${card.label}`));
  const stars = el('span', powerStars(card.power), 'storm-stars');
  stars.title = card.powerWhy;
  stars.setAttribute('aria-label', `Storm power ${card.power} of 5. ${card.powerWhy}`);
  head.append(stars);
  div.append(head);
  for (const w of card.warnings || []) div.append(warningEl(w));
  if (kid) div.append(el('p', card.kid, 'storm-kid'));
  const list = el('ul', '', 'storm-stats');
  for (const s of card.stats) {
    const li = el('li', '', `grade-${s.grade}`);
    const bar = el('i', '', 'stat-bar');
    bar.style.setProperty('--w', `${Math.max(8, s.grade * 25)}%`);
    bar.style.setProperty('--c', GRADE_COLORS[s.grade]);
    li.append(el('span', `${s.icon} ${s.label}`, 'stat-name'), el('b', s.value), ...(s.key === 'motion' ? [] : [bar]), el('small', kid ? s.kid : s.detail || ''));
    list.append(li);
  }
  div.append(list);
  for (const n of card.notes || []) div.append(el('p', kid ? n.kid : n.text, 'storm-note'));
  div.append(el('div', `Radar ${card.radar || ''}${card.falling ? ` · ${card.falling === 'hail' ? 'rain and hail' : card.falling} falling` : ''}`, 'cam-meta'));
  return div;
}

function drawCells(group, cells, opts = {}) {
  group.clearLayers();
  for (const c of cells) {
    const color = CELL_LEVELS[c.level].color;
    if (c.track.length) {
      L.polyline([[c.lat, c.lon], ...c.track.map((p) => [p.lat, p.lon])], { color, weight: 2, opacity: 0.9, dashArray: '4 4', interactive: false }).addTo(group);
      for (const p of c.track) L.circleMarker([p.lat, p.lon], { radius: 2.5, color, weight: 1, fillColor: '#fff', fillOpacity: 1, interactive: false }).addTo(group);
    }
    const mk = L.marker([c.lat, c.lon], { icon: cellIcon(c), title: CELL_LEVELS[c.level].label, zIndexOffset: CELL_LEVELS[c.level].rank * 100 });
    // The report card replaces the popup's content (so Leaflet re-pans to fit
    // it); closing the popup puts the short summary back for next time.
    const summary = () => cellPopup(c, { ...opts, onCard: (node) => mk.setPopupContent(node) });
    mk.bindPopup(summary, { maxWidth: 280 }).on('popupclose', () => mk.setPopupContent(summary)).addTo(group);
  }
}

// The encoded grid -> a small image, stretched over the view and smoothed by the browser.
// `only` limits it to some types (the model's mix and ice, over the radar's rain and snow).
export function ptypeImage(g, only = null) {
  const canvas = document.createElement('canvas');
  canvas.width = g.cols;
  canvas.height = g.rows;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;
  for (let r = 0; r < g.rows; r++) {
    for (let c = 0; c < g.cols; c++) {
      const t = PTYPE_FROM_CODE[g.cells[r * g.cols + c]];
      if (!t || (only && !only.includes(t))) continue;
      ctx.fillStyle = PTYPES[t].color;
      ctx.fillRect(c, r, 1, 1);
    }
  }
  return canvas.toDataURL('image/png');
}

export function useStormLayers(mapRef, show, deps) {
  const showRef = useRef(show);
  showRef.current = show;
  const [info, setInfo] = useState({ cells: '', ptype: '' });
  const [counts, setCounts] = useState(null);
  const [radarLegend, setRadarLegend] = useState(null);
  const reload = useRef(() => {});

  useEffect(() => {
    const m = mapRef.current;
    if (!m) return undefined;
    let cancelled = false;
    let timer;
    if (!m.getPane('ptypePane')) {
      const pane = m.createPane('ptypePane');
      pane.style.zIndex = 250; // over the base map and radar tiles, under pins and warnings
      pane.style.pointerEvents = 'none';
    }
    if (!m.getPane('ptypeRadarPane')) {
      const pane = m.createPane('ptypeRadarPane');
      pane.style.zIndex = 245; // over the radar tiles, under the model's mix and ice tint
      pane.style.pointerEvents = 'none';
    }
    const cellGroup = L.layerGroup().addTo(m);
    let overlay = null;
    let radarOverlay = null;
    const clearPtype = () => { overlay?.remove(); overlay = null; radarOverlay?.remove(); radarOverlay = null; };
    const load = () => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        const b = m.getBounds();
        const q = `south=${b.getSouth()}&west=${b.getWest()}&north=${b.getNorth()}&east=${b.getEast()}`;
        if (!showRef.current.cells || m.getZoom() < CELL_MIN_ZOOM) {
          cellGroup.clearLayers();
          setInfo((i) => ({ ...i, cells: showRef.current.cells ? 'Zoom in to see storm tracks' : '' }));
        } else {
          api(`/api/cells?${q}`).then((r) => {
            if (cancelled) return;
            // Leave the pins alone while a storm's popup is open: redrawing
            // would close it (opening a report card pans the map).
            if (!cellGroup.getLayers().some((l) => l.isPopupOpen?.())) drawCells(cellGroup, r.cells || []);
            const strong = (r.cells || []).filter((c) => c.level !== 'storm').length;
            const warned = (r.cells || []).filter((c) => c.warnings?.length).length;
            setInfo((i) => ({ ...i, cells: r.cells?.length ? `${r.cells.length} storm cell${r.cells.length === 1 ? '' : 's'}${strong ? ` (${strong} strong)` : ''}${warned ? `, ${warned} under a warning` : ''}` : '' }));
          }).catch(() => !cancelled && setInfo((i) => ({ ...i, cells: 'Storm tracks unavailable' })));
        }
        if (!showRef.current.ptype || m.getZoom() < PTYPE_MIN_ZOOM) {
          clearPtype();
          setCounts(null);
          setInfo((i) => ({ ...i, ptype: showRef.current.ptype ? 'Zoom in to see rain and snow' : '' }));
        } else {
          // The radar draws as soon as it arrives; the model (mix and ice, or
          // everything outside the radar's reach) follows when it does.
          const radarP = api(`/api/mrms/ptype/info?${q}`).catch(() => null);
          const modelP = api(`/api/radar/ptype?${q}`).catch(() => null);
          const radarTime = (r) => (r.validTime ? ` (radar ${new Date(r.validTime).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })})` : '');
          // The radar layer covers the lower 48; use it when the view overlaps it.
          const overlaps = (rb) => !!rb && b.getSouth() < rb.north && b.getNorth() > rb.south && b.getWest() < rb.east && b.getEast() > rb.west;
          radarP.then((r) => {
            if (cancelled || !overlaps(r?.bounds)) return;
            const rb = r.bounds;
            const url = `${r.image}?t=${encodeURIComponent(r.validTime || Date.now())}`;
            radarOverlay?.remove();
            radarOverlay = L.imageOverlay(url, [[rb.south, rb.west], [rb.north, rb.east]], { pane: 'ptypeRadarPane', opacity: 0.9, className: 'ptype-radar-overlay', interactive: false, attribution: 'Rain & snow: NOAA MRMS' }).addTo(m);
            const c = { rain: r.counts?.rain || 0, snow: r.counts?.snow || 0, hail: r.counts?.hail || 0, mix: 0, ice: 0 };
            setCounts(c);
            setRadarLegend(r.legend);
            setInfo((i) => ({ ...i, ptype: `${ptypeInfo(c)}${radarTime(r)}` }));
          });
          Promise.all([radarP, modelP]).then(([r, g]) => {
            if (cancelled) return;
            const useRadar = overlaps(r?.bounds);
            if (!useRadar) { radarOverlay?.remove(); radarOverlay = null; }
            overlay?.remove();
            overlay = null;
            const img = g && ptypeImage(g, useRadar ? ['mix', 'ice'] : null);
            if (img) overlay = L.imageOverlay(img, [[g.south, g.west], [g.north, g.east]], { pane: 'ptypePane', opacity: 0.42, className: 'ptype-overlay', interactive: false }).addTo(m);
            if (!useRadar && !g) {
              setCounts(null);
              setRadarLegend(null);
              setInfo((i) => ({ ...i, ptype: 'Rain/snow layer unavailable' }));
              return;
            }
            const c = useRadar
              ? { rain: r.counts?.rain || 0, snow: r.counts?.snow || 0, hail: r.counts?.hail || 0, mix: g?.counts?.mix || 0, ice: g?.counts?.ice || 0 }
              : g.counts;
            setCounts(c);
            setRadarLegend(useRadar ? r.legend : null);
            setInfo((i) => ({ ...i, ptype: `${ptypeInfo(c)}${useRadar ? radarTime(r) : ' (model)'}` }));
          });
        }
      }, 450);
    };
    reload.current = load;
    m.on('moveend', load);
    load();
    const every = setInterval(load, 2 * 60_000);
    return () => {
      cancelled = true;
      clearTimeout(timer);
      clearInterval(every);
      m.off('moveend', load);
      cellGroup.remove();
      clearPtype();
    };
  }, deps); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { reload.current(); }, [show.cells, show.ptype]);

  return { info: [show.cells && info.cells, show.ptype && info.ptype].filter(Boolean).join(' · '), counts: show.ptype ? counts : null, radarLegend: show.ptype ? radarLegend : null };
}
