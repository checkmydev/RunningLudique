import { describe, expect, it } from 'vitest';
import { creerAlea } from './alea';

describe('creerAlea', () => {
  it('est déterministe et reste dans [0, 1[', () => {
    const a = creerAlea(42);
    const b = creerAlea(42);
    const suite = Array.from({ length: 100 }, () => a());
    expect(Array.from({ length: 100 }, () => b())).toEqual(suite);
    expect(suite.every((x) => x >= 0 && x < 1)).toBe(true);
    expect(new Set(suite).size).toBeGreaterThan(90);
  });
});
