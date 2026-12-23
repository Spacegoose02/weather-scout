import { test } from 'node:test';
import assert from 'node:assert/strict';
import { dayAt, isDay } from '../src/homeday.js';

test('home day follows the home UTC offset, not UTC', () => {
  const evening = Date.parse('2026-12-23T00:30:00Z'); // 7:30 PM in Virginia on Dec 22
  assert.equal(dayAt(-5 * 3600, evening), '2026-12-22');
  assert.equal(dayAt(0, evening), '2026-12-23');
  assert.equal(dayAt(undefined, evening), '2026-12-23');
  assert.ok(isDay('2026-12-22'));
  assert.ok(!isDay('12/22/2026'));
});
