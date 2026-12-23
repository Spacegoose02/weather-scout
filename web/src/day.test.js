import { describe, it, expect } from 'vitest';
import { localDay } from './day.js';

describe('localDay', () => {
  it('uses the device calendar, not UTC', () => {
    const d = new Date(2026, 11, 22, 23, 30); // 11:30 PM local on Dec 22
    expect(localDay(d)).toBe('2026-12-22');
  });
});
