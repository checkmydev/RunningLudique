import { describe, expect, it } from 'vitest';
import type { Stockage } from '../streetview/reglages';
import {
  CLES_VILLE,
  ecrireJetonCesium,
  ecrireVue,
  jetonCesiumEffectif,
  jetonCesiumPlausible,
  lireJetonCesium,
  lireVue,
} from './reglages';

function stockageMemoire(): Stockage & { donnees: Map<string, string> } {
  const donnees = new Map<string, string>();
  return {
    donnees,
    getItem: (k) => donnees.get(k) ?? null,
    setItem: (k, v) => void donnees.set(k, v),
    removeItem: (k) => void donnees.delete(k),
  };
}

const casse: Stockage = {
  getItem() {
    throw new Error('bloqué');
  },
  setItem() {
    throw new Error('bloqué');
  },
  removeItem() {
    throw new Error('bloqué');
  },
};

describe('jeton Cesium ion', () => {
  it('gardé sans espaces, effacé si vide', () => {
    const s = stockageMemoire();
    expect(lireJetonCesium(s)).toBe('');
    ecrireJetonCesium(s, '  eyJabc.def.ghi \n');
    expect(s.donnees.get(CLES_VILLE.jeton)).toBe('eyJabc.def.ghi');
    expect(lireJetonCesium(s)).toBe('eyJabc.def.ghi');
    ecrireJetonCesium(s, '   ');
    expect(s.donnees.has(CLES_VILLE.jeton)).toBe(false);
  });

  it('jeton effectif : celui saisi, sinon le jeton intégré au site', () => {
    const s = stockageMemoire();
    expect(jetonCesiumEffectif(s, '')).toBe('');
    expect(jetonCesiumEffectif(s, ' eyJintegre.a.b ')).toBe('eyJintegre.a.b');
    ecrireJetonCesium(s, 'eyJsaisi.c.d');
    expect(jetonCesiumEffectif(s, 'eyJintegre.a.b')).toBe('eyJsaisi.c.d');
    expect(jetonCesiumEffectif(casse, 'eyJintegre.a.b')).toBe('eyJintegre.a.b');
  });

  it('stockage indisponible : pas d’exception', () => {
    expect(() => ecrireJetonCesium(casse, 'x')).not.toThrow();
    expect(lireJetonCesium(casse)).toBe('');
    expect(lireVue(casse)).toBe('drone');
    expect(() => ecrireVue(casse, 'coureur')).not.toThrow();
  });

  it('forme plausible (JWT)', () => {
    expect(jetonCesiumPlausible('eyJhbGciOiJIUzI1NiJ9.eyJqdGkiOiIxIn0.abc_DEF-123')).toBe(true);
    expect(jetonCesiumPlausible('  eyJa.b.c ')).toBe(true);
    expect(jetonCesiumPlausible('MLY|123|abc')).toBe(false);
    expect(jetonCesiumPlausible('eyJabc')).toBe(false);
  });
});

describe('vue', () => {
  it('drone par défaut, coureur mémorisé', () => {
    const s = stockageMemoire();
    expect(lireVue(s)).toBe('drone');
    ecrireVue(s, 'coureur');
    expect(lireVue(s)).toBe('coureur');
    s.setItem(CLES_VILLE.vue, 'n’importe quoi');
    expect(lireVue(s)).toBe('drone');
  });
});
