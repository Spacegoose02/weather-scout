import { describe, it, expect } from 'vitest';
import { createTileQueue } from './tileQueue.js';

const tick = () => new Promise((r) => setTimeout(r, 0));

describe('radar tile queue', () => {
  it('runs a few at a time, the shown frame first, and skips dropped tiles', async () => {
    const q = createTileQueue(2);
    const order = [];
    const gates = [];
    const job = (name, priority, alive = () => true) => ({
      priority: () => priority,
      alive,
      cancel: () => order.push(`skip ${name}`),
      run: () => new Promise((r) => { order.push(name); gates.push(r); }),
    });
    q.add(job('a', 0));
    q.add(job('b', 0));
    q.add(job('hidden', 0));
    q.add(job('gone', 5, () => false));
    q.add(job('shown', 1));
    await tick();
    expect(order).toEqual(['a', 'b']);
    expect(q.active).toBe(2);
    gates.shift()();
    await tick();
    expect(order).toEqual(['a', 'b', 'skip gone', 'shown']);
    gates.shift()();
    await tick();
    expect(order.at(-1)).toBe('hidden');
    gates.forEach((g) => g());
    await tick();
    expect(q.size).toBe(0);
  });
});
