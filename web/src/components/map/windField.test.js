import { describe, it, expect } from 'vitest';
import { sampleWind, windColor, WIND_LEGEND } from './windField.js';

const grid = { south: 0, north: 2, west: 0, east: 2, rows: 2, cols: 2, u: [0, 10, 0, 10], v: [4, 4, 0, 0] };

describe('wind particles', () => {
  it('blends the grid between cell centres', () => {
    expect(sampleWind(grid, 1.5, 0.5)).toEqual([0, 4]);
    expect(sampleWind(grid, 1, 1)).toEqual([5, 2]);
    expect(sampleWind(grid, 3, 1)).toBeNull();
  });
  it('colours by speed', () => {
    expect(windColor(1)).not.toBe(windColor(20));
    expect(WIND_LEGEND).toHaveLength(5);
  });
});
