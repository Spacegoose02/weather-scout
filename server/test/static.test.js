import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { staticCache, buildApp } from '../src/app.js';
import { loadConfig } from '../src/config.js';
import { mockFetch } from './helpers.js';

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

test('the built web app is served, with its cache headers', async () => {
  const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ws-static-'));
  const dist = path.join(dataDir, 'dist');
  fs.mkdirSync(path.join(dist, 'assets'), { recursive: true });
  fs.writeFileSync(path.join(dist, 'index.html'), '<!doctype html><title>Weather Scout</title>');
  fs.writeFileSync(path.join(dist, 'assets', 'index-ChIiH13Y.js'), 'console.log(1)');
  const app = await buildApp({ config: loadConfig({ DATA_DIR: dataDir, WEB_DIST: dist }), fetchImpl: mockFetch(), logger: false });
  const page = await app.inject({ url: '/' });
  assert.equal(page.statusCode, 200, page.body);
  assert.match(page.body, /Weather Scout/);
  assert.equal(page.headers['cache-control'], 'no-cache');
  const js = await app.inject({ url: '/assets/index-ChIiH13Y.js' });
  assert.equal(js.statusCode, 200);
  assert.equal(js.headers['cache-control'], 'public, max-age=31536000, immutable');
  const deep = await app.inject({ url: '/some/route' });
  assert.equal(deep.statusCode, 200, 'app routes fall back to the page');
  await app.close();
});
