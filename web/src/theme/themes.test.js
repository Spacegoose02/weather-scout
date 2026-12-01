import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { THEMES, GROUPS, resolveTheme, weatherTheme, themeById, isChristmasSeason } from './themes.js';

const w = (current, alerts = [], temp = '°F') => ({ forecast: { current, units: { temp } }, alerts });

describe('themes', () => {
  it('every theme has CSS and a known group', () => {
    const css = readFileSync(new URL('./theme.css', import.meta.url), 'utf8');
    const groups = GROUPS.map(([g]) => g);
    for (const t of THEMES) {
      expect(css).toContain(`:root[data-theme='${t.id}'] {`);
      expect(groups).toContain(t.group);
    }
  });

  it('ids are unique', () => {
    expect(new Set(THEMES.map((t) => t.id)).size).toBe(THEMES.length);
  });

  it('falls back to light for unknown ids', () => {
    expect(themeById('nope').id).toBe('light');
    expect(resolveTheme('nope').id).toBe('light');
  });

  const nov = new Date(2026, 10, 15, 12);
  const dec = new Date(2026, 11, 24, 12);

  it('auto follows the device', () => {
    expect(resolveTheme('auto', { systemDark: true, now: nov }).id).toBe('dark');
    expect(resolveTheme(undefined, { systemDark: false, now: nov }).id).toBe('light');
  });

  it('December puts on the Christmas look, unless it is switched off', () => {
    expect(isChristmasSeason(dec)).toBe(true);
    expect(isChristmasSeason(new Date(2027, 0, 1))).toBe(false);
    expect(resolveTheme('auto', { now: dec }).id).toBe('rocky-christmas');
    expect(resolveTheme('auto', { now: dec }).why).toMatch(/Santa hat/);
    expect(resolveTheme('auto', { now: dec, systemDark: true }).id).toBe('rocky-christmas-eve');
    expect(resolveTheme('auto', { now: dec, holidays: false }).id).toBe('light');
    expect(resolveTheme('weather', { now: dec, weather: w({ code: 0, isDay: true }) }).id).toBe('rocky-christmas');
    expect(resolveTheme('weather', { now: dec, weather: w({ code: 0, isDay: false }) }).id).toBe('rocky-christmas-eve');
    expect(resolveTheme('weather', { now: dec, holidays: false, weather: w({ code: 73, isDay: true }) }).id).toBe('rocky-snow');
    // A picked theme stays, and storm alert colors still win.
    expect(resolveTheme('aurora', { now: dec }).id).toBe('aurora');
    expect(resolveTheme('weather', { now: dec, weather: w({ code: 95 }, [{ event: 'Tornado Warning' }]) }).id).toBe('tornado');
  });

  it('the Christmas themes dress Rocky for Christmas', () => {
    for (const id of ['rocky-christmas', 'rocky-christmas-eve']) {
      expect(themeById(id).group).toBe('holiday');
      expect(themeById(id).outfit).toEqual(['christmas-sweater', 'santa-hat', 'candy-cane']);
    }
  });

  it('a picked theme stays put whatever the weather', () => {
    expect(resolveTheme('aurora', { weather: w({ code: 95 }) }).id).toBe('aurora');
  });

  it('Rocky picks from the weather', () => {
    expect(weatherTheme(w({ code: 95, isDay: true })).id).toBe('thunderstorm');
    expect(weatherTheme(w({ code: 73, isDay: true })).id).toBe('rocky-snow');
    expect(weatherTheme(w({ code: 63, isDay: true })).id).toBe('rainy');
    expect(weatherTheme(w({ code: 45, isDay: true })).id).toBe('cloudy');
    expect(weatherTheme(w({ code: 0, isDay: true, temp: 80 })).id).toBe('sunny');
    expect(weatherTheme(w({ code: 0, isDay: true, temp: 101 })).id).toBe('heatwave');
    expect(weatherTheme(w({ code: 0, isDay: true, temp: 30 }, [], '°C')).id).toBe('sunny');
    expect(weatherTheme(w({ code: 0, isDay: false })).id).toBe('aurora');
    expect(weatherTheme(w({ code: 3, isDay: false })).id).toBe('dark');
    expect(weatherTheme(w({ code: 2, isDay: true })).id).toBe('light');
  });

  it('alerts beat conditions', () => {
    expect(weatherTheme(w({ code: 0, isDay: true }, [{ event: 'Hurricane Warning' }])).id).toBe('hurricane');
    expect(weatherTheme(w({ code: 95 }, [{ event: 'Tornado Warning' }])).id).toBe('tornado');
    expect(weatherTheme(w({ code: 3 }, [{ event: 'Blizzard Warning' }])).id).toBe('blizzard');
    expect(weatherTheme(w({ code: 0, isDay: true, temp: 90 }, [{ event: 'Heat Advisory' }])).id).toBe('heatwave');
  });

  it('every weather pick explains itself and exists', () => {
    const r = weatherTheme(w({ code: 95 }));
    expect(r.why).toMatch(/thunder/i);
    expect(THEMES.some((t) => t.id === r.id)).toBe(true);
  });

  it('"Let Rocky pick" waits on the device setting until weather loads', () => {
    expect(resolveTheme('weather', { systemDark: true, now: nov }).id).toBe('dark');
  });
});
