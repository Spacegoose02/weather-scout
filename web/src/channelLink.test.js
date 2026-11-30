import { describe, it, expect } from 'vitest';
import { channelHref } from './components/Header.jsx';

describe('the TV button', () => {
  it('opens the channel for the place on screen, in its units', () => {
    expect(channelHref({ lat: 40.71, lon: -74.01, name: 'New York, NY' }, 'metric')).toBe('/channel?lat=40.71&lon=-74.01&name=New+York%2C+NY&units=metric');
  });
  it('opens the Rocky Kids theme from Kid mode, and the home place with no location', () => {
    expect(channelHref(null, 'imperial', true)).toBe('/channel?units=imperial&theme=kids');
    expect(channelHref(null, null)).toBe('/channel');
  });
});
