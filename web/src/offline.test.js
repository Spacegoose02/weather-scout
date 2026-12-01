import { describe, it, expect, beforeEach } from 'vitest';
import { noteOffline, offlineState, serverWide, retryDelay } from './offline.js';

describe('offline banner triggers', () => {
  beforeEach(() => noteOffline('/api/weather?lat=1', null));

  it('one slow or broken card does not say the app is offline', () => {
    noteOffline('/api/models?lat=1', '2026-06-10T14:25:00Z', 'slow');
    expect(offlineState().offline).toBe(false);
    noteOffline('/api/news', '2026-06-10T14:25:00Z', 'upstream:502:Could not reach the news feed');
    expect(offlineState().offline).toBe(false);
  });

  it('any request can still say the server is out of reach', () => {
    noteOffline('/api/models?lat=1', '2026-06-10T14:25:00Z', 'network');
    expect(offlineState()).toMatchObject({ offline: true, reason: 'network' });
    noteOffline('/api/weather?lat=1', null);
    expect(offlineState().offline).toBe(false);
    noteOffline('/api/news', '2026-06-10T14:25:00Z', 'proxy:502');
    expect(offlineState().offline).toBe(true);
  });

  it('the weather itself still shows slow and upstream trouble', () => {
    noteOffline('/api/weather?lat=1', '2026-06-10T14:25:00Z', 'slow');
    expect(offlineState()).toMatchObject({ offline: true, reason: 'slow' });
  });

  it('server-wide reasons and retry timing', () => {
    expect(serverWide('network')).toBe(true);
    expect(serverWide(null)).toBe(true);
    expect(serverWide('signin')).toBe(true);
    expect(serverWide('proxy:504')).toBe(true);
    expect(serverWide('slow')).toBe(false);
    expect(serverWide('upstream:502:x')).toBe(false);
    expect([0, 1, 2, 3, 9].map(retryDelay)).toEqual([10_000, 20_000, 40_000, 60_000, 60_000]);
  });
});
