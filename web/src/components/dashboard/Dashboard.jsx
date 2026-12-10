import { Component, lazy, Suspense, useRef, useState } from 'react';
import CurrentConditions from '../CurrentConditions.jsx';
import HourlyTimeline from '../HourlyTimeline.jsx';
import DailyForecast from '../DailyForecast.jsx';
import TextForecast from '../TextForecast.jsx';
import Details from '../Details.jsx';
import HealthSky from '../HealthSky.jsx';
import Allergy from '../Allergy.jsx';
import Coast from '../Coast.jsx';
import WhyNow from '../learn/WhyNow.jsx';
import AirSensorsCard from '../air/AirSensorsCard.jsx';
import MarineCard from '../ocean/MarineCard.jsx';
import ClimateCard from '../climate/ClimateCard.jsx';
import BackyardCard from '../forecast/BackyardCard.jsx';
import OddsCard from '../forecast/OddsCard.jsx';
import { RainNext, AirUv, Wind } from '../NowCards.jsx';
import { CamerasCard, AlertsCard, RockyCard, DenDutyCard } from './SmallCards.jsx';
import Journal from './Journal.jsx';
// Leaflet is big: load the radar card on its own so the dashboard paints first.
const RadarCard = lazy(() => import('./RadarCard.jsx'));
const RadarLoading = () => (
  <section className="card dash-radar">
    <div className="card-title"><h2>📡 Radar</h2><span className="hint">Loading…</span></div>
    <div className="dash-radar-map" />
  </section>
);
import Stargazing from './Stargazing.jsx';
import SafetyCard from '../safety/SafetyCard.jsx';
import OnThisDay from '../history/OnThisDay.jsx';
import GearChecklist from './GearChecklist.jsx';
import BestTimes from './BestTimes.jsx';
import Reports from '../hazards/Reports.jsx';
import FloodCard from '../hazards/FloodCard.jsx';
import SpcOutlookCard from '../hazards/SpcOutlookCard.jsx';
import WinterCard from '../winter/WinterCard.jsx';
import TripCard from '../winter/TripCard.jsx';
import StormTracker from '../hazards/StormTracker.jsx';
import FireSmoke from '../hazards/FireSmoke.jsx';
import Aurora from './Aurora.jsx';
import HailCheck from './HailCheck.jsx';
import Scorecard from './Scorecard.jsx';
import StormPhoto from '../kid/StormPhoto.jsx';
import NiceDay from './NiceDay.jsx';
import SpaceWeather from './SpaceWeather.jsx';
import SeasonOdds from '../history/SeasonOdds.jsx';
import SchoolCard from '../winter/SchoolCard.jsx';
import NationalCard from '../national/NationalCard.jsx';
import GardenCard from '../garden/GardenCard.jsx';
import RecapCard from '../recap/RecapCard.jsx';
import ScienceStation from '../science/ScienceStation.jsx';
import { useDashboard } from '../../dashboard/useDashboard.js';
import { CARD, CARD_GROUPS, SIZE_NAMES, hidden, addCard, removeCard, moveCard, nudgeCard, resizeCard } from '../../dashboard/layout.js';
import { usePackedGrid } from '../../dashboard/usePackedGrid.js';
import '../../dashboard/dashboard.css';
import { t, locale } from '../../i18n.js';

function renderCard(id, size, ctx) {
  const { weather, location, units, kidMode, user } = ctx;
  switch (id) {
    case 'current': return <CurrentConditions weather={weather} kidMode={kidMode} />;
    case 'forecast': return <DailyForecast daily={weather.forecast.daily} units={weather.forecast.units} />;
    case 'textfc': return location ? <TextForecast location={location} units={units} kidMode={kidMode} size={size} /> : null;
    case 'hourly': return <HourlyTimeline hourly={weather.forecast.hourly} units={weather.forecast.units} />;
    case 'details': return <Details weather={weather} />;
    case 'rain': return <RainNext forecast={weather.forecast} location={location} />;
    case 'wind': return <Wind forecast={weather.forecast} />;
    case 'air': return <AirUv air={weather.air} forecast={weather.forecast} />;
    case 'health': return <HealthSky weather={weather} />;
    case 'allergy': return <Allergy weather={weather} />;
    case 'tides': return location ? <Coast location={location} units={units} onMap={() => ctx.onTab('map')} /> : null;
    case 'radar': return location ? <Suspense fallback={<RadarLoading />}><RadarCard location={location} size={size} onOpen={() => ctx.onTab('map')} /></Suspense> : null;
    case 'cameras': return location ? <CamerasCard location={location} size={size} onOpen={() => ctx.onTab('map')} /> : null;
    case 'alerts': return <AlertsCard weather={weather} kidMode={kidMode} onAlerts={ctx.onAlerts} />;
    case 'why': return <WhyNow weather={weather} audience={kidMode ? 'kid' : 'adult'} onTopic={() => ctx.onTab('learn')} limit={size === 'l' ? 6 : 4} />;
    case 'rocky': return <RockyCard weather={weather} size={size} onKids={() => ctx.onTab('kids')} />;
    case 'safety': return <SafetyCard weather={weather} user={user} kidMode={kidMode} />;
    case 'denduty': return <DenDutyCard weather={weather} isAdmin={!!user?.isAdmin} onAdmin={ctx.onAdmin} />;
    case 'journal': return <Journal weather={weather} user={user} size={size} onSignIn={ctx.onSignIn} />;
    case 'history': return location ? <OnThisDay location={location} units={units} kidMode={kidMode} size={size} onKids={() => ctx.onTab('kids', 'explore')} /> : null;
    case 'stars': return location ? <Stargazing weather={weather} location={location} kidMode={kidMode} size={size} /> : null;
    case 'stormpic': return <StormPhoto date={weather.kid?.date} isAdmin={!!user?.isAdmin} compact size={size} onKids={() => ctx.onTab('kids')} />;
    case 'gear': return <GearChecklist weather={weather} kidMode={kidMode} size={size} />;
    case 'reports': return location ? <Reports location={location} user={user} kidMode={kidMode} size={size} onSignIn={ctx.onSignIn} /> : null;
    case 'cells': return location ? <StormTracker location={location} kidMode={kidMode} size={size} /> : null;
    case 'winter': return <WinterCard weather={weather} kidMode={kidMode} size={size} />;
    case 'trip': return location ? <TripCard location={location} units={units} size={size} /> : null;
    case 'spc': return <SpcOutlookCard location={location} kidMode={kidMode} size={size} />;
    case 'flood': return location ? <FloodCard location={location} kidMode={kidMode} size={size} /> : null;
    case 'fire': return location ? <FireSmoke weather={weather} location={location} kidMode={kidMode} size={size} /> : null;
    case 'climate': return location ? <ClimateCard location={location} kidMode={kidMode} size={size} /> : null;
    case 'marine': return location ? <MarineCard location={location} units={units} kidMode={kidMode} size={size} /> : null;
    case 'aqs': return location ? <AirSensorsCard weather={weather} location={location} kidMode={kidMode} size={size} /> : null;
    case 'backyard': return location ? <BackyardCard location={location} units={units} kidMode={kidMode} size={size} /> : null;
    case 'odds': return location ? <OddsCard location={location} units={units} kidMode={kidMode} size={size} /> : null;
    case 'plan': return <BestTimes weather={weather} units={units} kidMode={kidMode} size={size} />;
    case 'hail': return location ? <HailCheck location={location} kidMode={kidMode} size={size} /> : null;
    case 'aurora': return location ? <Aurora location={location} kidMode={kidMode} size={size} /> : null;
    case 'scorecard': return location ? <Scorecard location={location} units={units} kidMode={kidMode} size={size} /> : null;
    case 'national': return <NationalCard location={location} kidMode={kidMode} size={size} />;
    case 'nice': return <NiceDay weather={weather} kidMode={kidMode} size={size} />;
    case 'space': return <SpaceWeather kidMode={kidMode} size={size} />;
    case 'season': return location ? <SeasonOdds location={location} units={units} kidMode={kidMode} size={size} /> : null;
    case 'school': return location ? <SchoolCard location={location} kidMode={kidMode} size={size} isAdmin={!!user?.isAdmin} onAdmin={ctx.onAdmin} /> : null;
    case 'garden': return location ? <GardenCard location={location} units={units} kidMode={kidMode} size={size} /> : null;
    case 'recap': return location ? <RecapCard location={location} units={units} kidMode={kidMode} size={size} user={user} onAlerts={ctx.onAlerts} /> : null;
    case 'science': return location ? <ScienceStation location={location} units={units} user={user} kidMode={kidMode} size={size} onSignIn={ctx.onSignIn} /> : null;
    default: return null;
  }
}

// One broken card should never take the whole page down.
class CardBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { failed: false };
  }

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    if (this.state.failed) return <section className="card"><h2>{this.props.title}</h2><p className="hint">{t('This card hit a snag. Reload the page to try again.')}</p></section>;
    return this.props.children;
  }
}

export default function Dashboard({ weather, location, units, kidMode, user, loading, onTab, onSignIn, onAlerts, onAdmin }) {
  const dash = useDashboard(user);
  const [editing, setEditing] = useState(false);
  const [dragging, setDragging] = useState(null);
  const [adding, setAdding] = useState(false);
  const dragRef = useRef(null);
  const gridRef = useRef(null);
  const packed = usePackedGrid(gridRef);
  const ctx = { weather, location, units, kidMode, user, onTab, onSignIn, onAlerts, onAdmin };
  const { layout, update } = dash;
  const canEdit = !!user;
  const isEditing = editing && canEdit;
  const offList = hidden(layout);

  // Pointer-based dragging works the same for mouse, pen and touch.
  const startDrag = (e, id) => {
    e.preventDefault();
    e.currentTarget.setPointerCapture?.(e.pointerId);
    dragRef.current = id;
    setDragging(id);
  };
  const onDragMove = (e) => {
    const id = dragRef.current;
    if (!id) return;
    const over = document.elementFromPoint(e.clientX, e.clientY)?.closest('[data-card]');
    const target = over?.dataset.card;
    if (!target || target === id) return;
    update((l) => moveCard(l, id, l.cards.findIndex((c) => c.id === target)));
  };
  const endDrag = () => {
    dragRef.current = null;
    setDragging(null);
  };

  const at = weather.fetchedAt ? new Date(weather.fetchedAt).toLocaleTimeString(locale(), { hour: 'numeric', minute: '2-digit' }) : '';

  return (
    <div className="dash">
      <div className="dash-bar">
        {canEdit ? (
          <>
            <button className={isEditing ? '' : 'ghost'} onClick={() => { setEditing(!isEditing); setAdding(false); }} aria-pressed={isEditing}>
              {isEditing ? `✓ ${t('Done')}` : `✏️ ${t('Edit cards')}`}
            </button>
            {isEditing && (
              <>
                <button className="ghost" onClick={() => setAdding(!adding)} aria-expanded={adding}>{t('＋ Add cards')}{offList.length ? ` (${offList.length})` : ''}</button>
                {dash.custom && <button className="link" onClick={() => dash.reset().catch(() => {})}>Reset to {dash.houseDefault ? 'house' : 'standard'} layout</button>}
                {user.isAdmin && <button className="link" onClick={() => dash.shareAsDefault().catch(() => {})} title="Guests and new accounts start with this layout">Use for guests</button>}
                {user.isAdmin && dash.houseDefault && <button className="link" onClick={() => dash.clearHouseDefault().catch(() => {})}>Clear guest layout</button>}
                <span className="hint dash-save" aria-live="polite">
                  {dash.saving === 'saving' ? 'Saving…' : dash.saving === 'saved' ? 'Saved' : dash.saving === 'error' ? 'Could not save. Check your connection.' : ''}
                </span>
              </>
            )}
          </>
        ) : (
          <span className="hint">{t('Want your own cards?')} <button className="link" onClick={onSignIn}>{t('Sign in')}</button> {t('to pick, move and resize them.')}</span>
        )}
      </div>

      {isEditing && adding && (
        <div className="card dash-add">
          <h2>{t('Add a card')}</h2>
          {offList.length === 0 ? <p className="hint">Every card is already on your page.</p> : CARD_GROUPS.map(([g, label]) => {
            const list = offList.filter((c) => (c.group || 'weather') === g);
            if (!list.length) return null;
            return (
              <div key={g} className="dash-add-group">
                <h3>{t(label)}</h3>
                <ul>
                  {list.map((c) => (
                    <li key={c.id}>
                      <button className="ghost" onClick={() => update((l) => addCard(l, c.id, 0))}>
                        <span className="dash-add-emoji" aria-hidden>{c.emoji}</span>
                        <span><strong>{t(c.title)}</strong><small>{t(c.blurb)}</small></span>
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            );
          })}
        </div>
      )}

      {isEditing && <p className="hint dash-help">Drag a card by ⠿ (or use the arrows) to move it, pick S, M or L to resize, and ✕ to hide it. Changes save on their own.</p>}

      <div ref={gridRef} className={`dash-grid${packed ? ' packed' : ''}${isEditing ? ' editing' : ''}`} onPointerMove={dragging ? onDragMove : undefined} onPointerUp={endDrag} onPointerCancel={endDrag}>
        {layout.cards.map((c, i) => {
          const def = CARD[c.id];
          return (
            <div key={c.id} data-card={c.id} className={`dash-item size-${c.size}${dragging === c.id ? ' dragging' : ''}`}>
              {isEditing && (
                <div className="dash-tools">
                  <button className="dash-handle" onPointerDown={(e) => startDrag(e, c.id)} aria-label={`Drag ${def.title}`} title="Drag to move">⠿</button>
                  <span className="dash-name"><span aria-hidden>{def.emoji}</span> {t(def.title)}</span>
                  <button className="dash-icon" onClick={() => update((l) => nudgeCard(l, c.id, -1))} disabled={i === 0} aria-label={`Move ${def.title} earlier`}>◀</button>
                  <button className="dash-icon" onClick={() => update((l) => nudgeCard(l, c.id, 1))} disabled={i === layout.cards.length - 1} aria-label={`Move ${def.title} later`}>▶</button>
                  <span className="dash-sizes" role="group" aria-label={`${def.title} size`}>
                    {def.sizes.map((s) => (
                      <button key={s} className={c.size === s ? 'on' : ''} aria-pressed={c.size === s} title={SIZE_NAMES[s]} onClick={() => update((l) => resizeCard(l, c.id, s))}>{s.toUpperCase()}</button>
                    ))}
                  </span>
                  <button className="dash-icon dash-remove" onClick={() => update((l) => removeCard(l, c.id))} aria-label={`Hide ${def.title}`}>✕</button>
                </div>
              )}
              <div className="dash-body">
                <CardBoundary title={def.title}>{renderCard(c.id, c.size, ctx)}</CardBoundary>
              </div>
            </div>
          );
        })}
        {layout.cards.length === 0 && (
          <div className="card dash-empty">
            <p>Your page is empty. {canEdit ? 'Tap “Add cards” to pick some.' : ''}</p>
            {canEdit && !isEditing && <button onClick={() => { setEditing(true); setAdding(true); }}>Add cards</button>}
          </div>
        )}
      </div>

      <p className="source">
        Forecast: {weather.forecast.blend
          ? <span title={weather.forecast.blend.note}>smart blend of {weather.forecast.blend.sources.map((x) => `${x.name} ${x.weight}%`).join(', ')}</span>
          : weather.forecast.source}.
        {weather.forecast.stale && weather.forecast.savedAt ? ` Every forecast source is down, so this is the copy saved at ${new Date(weather.forecast.savedAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}.` : ''}
        {' '}Alerts: {weather.alertsSource || 'National Weather Service'}.
        {loading ? ' Updating…' : ` ${t('Updated {t}', { t: at })}.`}
      </p>
    </div>
  );
}
