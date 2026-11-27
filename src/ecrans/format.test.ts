import { describe, expect, it } from 'vitest';
import { formaterAllure, formaterDistance, formaterDuree } from './format';

describe('formats', () => {
  it('durée', () => {
    expect(formaterDuree(0)).toBe('0:00');
    expect(formaterDuree(65.4)).toBe('1:05');
    expect(formaterDuree(3725)).toBe('1:02:05');
    expect(formaterDuree(-5)).toBe('0:00');
    expect(formaterDuree(NaN)).toBe('0:00');
    expect(formaterDuree(59.6)).toBe('0:59');
  });

  it('distance', () => {
    expect(formaterDistance(850.4)).toBe('850 m');
    expect(formaterDistance(1250)).toBe('1,25 km');
    expect(formaterDistance(999.6)).toBe('1,00 km');
    expect(formaterDistance(NaN)).toBe('0 m');
    expect(formaterDistance(-3)).toBe('0 m');
  });

  it('allure', () => {
    expect(formaterAllure(1000, 330)).toBe('5:30 /km');
    expect(formaterAllure(0, 10)).toBe('—');
    expect(formaterAllure(5, 10)).toBe('—');
    expect(formaterAllure(10, 600)).toBe('—');
    expect(formaterAllure(1000, 359.6)).toBe('6:00 /km');
  });
});
