import test from 'node:test';
import assert from 'node:assert/strict';
import { staticCache } from '../src/app.js';

test('hashed build files are cached for a year, compressed copies too', () => {
  for (const f of ['/app/web/dist/assets/index-ChIiH13Y.js', '/d/assets/basemap--RfiV2QN.js.br', '/d/assets/KidMode-CpCUL5UI.css.gz']) {
    assert.equal(staticCache(f), 'public, max-age=31536000, immutable', f);
  }
});

test('the page, service worker and manifest are always checked for a new version', () => {
  for (const f of ['/d/index.html', '/d/index.html.br', '/d/sw.js', '/d/watch.html.gz', '/d/manifest.webmanifest']) {
    assert.equal(staticCache(f), 'no-cache', f);
  }
});

test('other public files are kept for a day', () => {
  assert.equal(staticCache('/d/rocky/rocky.webp'), 'public, max-age=86400');
  assert.equal(staticCache('C:\\app\\dist\\icon-192.png'), 'public, max-age=86400');
});
