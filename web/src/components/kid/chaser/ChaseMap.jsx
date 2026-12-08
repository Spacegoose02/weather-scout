import { lazy, Suspense } from 'react';

// Leaflet is big, so the map itself loads on its own (ChaseMapView.jsx). The
// dashboard cards that use it paint first, with an empty map box of the same size.
const ChaseMapView = lazy(() => import('./ChaseMapView.jsx'));

export default function ChaseMap(props) {
  const { height = 340, label = 'Storm map', onPick } = props;
  return (
    <Suspense fallback={<div className={`chase-map${onPick ? ' pickable' : ''}`} style={{ height }} aria-label={label} aria-busy="true" />}>
      <ChaseMapView {...props} />
    </Suspense>
  );
}
