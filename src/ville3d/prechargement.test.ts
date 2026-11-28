import { describe, expect, it } from 'vitest';
import { Polyligne } from '../streetview/geo';
import {
  ANTICIPATION,
  avancerPreparation,
  distanceAnticipation,
  jetonDeRepli,
  nouvellePreparation,
  PAS_PRECHARGE_M,
  poseCameraPrechargement,
  positionsPrechargement,
  PRECHARGE_DEPART_M,
  PREPARATION,
  VISEE_PRECHARGE_M,
  type MesurePreparation,
} from './prechargement';
import { DRONE } from './suivi';

describe('distanceAnticipation', () => {
  it('au moins 150 m à l’arrêt ou en marchant', () => {
    expect(distanceAnticipation(0)).toBe(ANTICIPATION.minM);
    expect(distanceAnticipation(5)).toBe(ANTICIPATION.minM);
    expect(distanceAnticipation(-3)).toBe(ANTICIPATION.minM);
    expect(distanceAnticipation(Number.NaN)).toBe(ANTICIPATION.minM);
  });

  it('une minute de course devant, croissant avec la vitesse', () => {
    expect(distanceAnticipation(12)).toBeCloseTo(200);
    expect(distanceAnticipation(15)).toBeGreaterThan(distanceAnticipation(12));
  });

  it('au plus 300 m', () => {
    expect(distanceAnticipation(25)).toBe(ANTICIPATION.maxM);
  });
});

describe('positionsPrechargement', () => {
  // ligne droite vers le sud d'environ 2,2 km (comme le trajet simulé des tests e2e)
  const poly = new Polyligne(Array.from({ length: 21 }, (_, i) => ({ lat: 50.8467 - i * 0.001, lon: 4.3525 })));

  it('tous les 50 m sur les 300 m après le départ, orientées selon le trajet', () => {
    const pos = positionsPrechargement(poly, 500);
    expect(pos.map((p) => p.d)).toEqual([550, 600, 650, 700, 750, 800]);
    expect(pos).toHaveLength(PRECHARGE_DEPART_M / PAS_PRECHARGE_M);
    for (const p of pos) {
      expect(p.cap).toBeCloseTo(180, 0); // vers le sud
      expect(p.lat).toBeLessThan(poly.points[0].lat);
    }
  });

  it('bornées à l’arrivée, sans doublon', () => {
    const fin = poly.longueurM;
    const pos = positionsPrechargement(poly, fin - 100);
    expect(pos.map((p) => Math.round(p.d))).toEqual([Math.round(fin - 50), Math.round(fin)]);
    expect(positionsPrechargement(poly, fin)).toEqual([]);
  });

  it('départ négatif ramené au début du trajet ; pas invalide refusé', () => {
    expect(positionsPrechargement(poly, -50)[0].d).toBe(PAS_PRECHARGE_M);
    expect(() => positionsPrechargement(poly, 0, 300, 0)).toThrow();
  });
});

describe('poseCameraPrechargement', () => {
  it('à la hauteur de la vue drone, derrière le point, regard vers le sol loin devant', () => {
    const p = { x: 10, y: 50, z: -20 };
    const { position, cible } = poseCameraPrechargement(p, 90); // vers l'est
    expect(position.x).toBeCloseTo(10 - DRONE.recul);
    expect(position.y).toBeCloseTo(50 + DRONE.hauteur);
    expect(cible).toEqual({ x: expect.closeTo(10 + VISEE_PRECHARGE_M), y: 50, z: expect.closeTo(-20) });
  });
});

describe('avancerPreparation', () => {
  const pret: MesurePreparation = { progression: 1, enAttente: 0, racine: true, erreur: false };
  const charge: MesurePreparation = { progression: 0.4, enAttente: 12, racine: true, erreur: false };

  it('continue tant que des tuiles sont en attente ; pourcentage croissant, jamais 100 avant la fin', () => {
    let s = nouvellePreparation();
    s = avancerPreparation(s, 0.5, charge);
    expect(s.finie).toBe(false);
    expect(s.pourcent).toBe(40);
    s = avancerPreparation(s, 0.5, { ...charge, progression: 0.2 }); // nouvelle vague : le chiffre ne recule pas
    expect(s.pourcent).toBe(40);
    s = avancerPreparation(s, 0.5, { ...charge, progression: 1, enAttente: 1 });
    expect(s.pourcent).toBe(99);
    expect(s.finie).toBe(false);
  });

  it('finie après ~1 s complet et sans attente', () => {
    let s = nouvellePreparation();
    s = avancerPreparation(s, 0.5, pret);
    expect(s.finie).toBe(false);
    s = avancerPreparation(s, 0.3, charge); // une tuile arrive en file : le compteur repart
    s = avancerPreparation(s, 0.6, pret);
    expect(s.finie).toBe(false);
    s = avancerPreparation(s, 0.5, pret);
    expect(s.finie).toBe(true);
    expect(s.pourcent).toBe(100);
  });

  it('95 % suffit, mais pas sans tileset racine', () => {
    let s = nouvellePreparation();
    for (let i = 0; i < 10; i++) s = avancerPreparation(s, 0.2, { ...pret, progression: PREPARATION.seuil });
    expect(s.finie).toBe(true);
    let t = nouvellePreparation();
    for (let i = 0; i < 10; i++) t = avancerPreparation(t, 0.2, { ...pret, racine: false });
    expect(t.finie).toBe(false);
    expect(t.pourcent).toBe(0);
  });

  it('finie tout de suite en cas d’erreur', () => {
    expect(avancerPreparation(nouvellePreparation(), 0.016, { ...charge, erreur: true }).finie).toBe(true);
  });

  it('finie au plus tard après 30 s', () => {
    let s = nouvellePreparation();
    for (let i = 0; i < 299; i++) s = avancerPreparation(s, 0.1, charge);
    expect(s.finie).toBe(false);
    s = avancerPreparation(s, 0.2, charge);
    expect(s.finie).toBe(true);
  });

  it('une fois finie, ne change plus', () => {
    const fin = avancerPreparation(nouvellePreparation(), 0, { ...charge, erreur: true });
    expect(avancerPreparation(fin, 1, charge)).toBe(fin);
  });
});

describe('jetonDeRepli', () => {
  const base = {
    erreur: 'Ville 3D : jeton Cesium ion refusé (invalide ou expiré). Vérifie-le dans les réglages.',
    jetonUtilise: 'saisi',
    jetonSaisi: 'saisi',
    integre: 'integre',
    dejaReessaye: false,
  };

  it('jeton saisi refusé et jeton intégré disponible : repli sur le jeton intégré', () => {
    expect(jetonDeRepli(base)).toBe('integre');
    expect(jetonDeRepli({ ...base, erreur: 'Ville 3D : accès refusé par Cesium ion (URL non autorisée pour ce jeton, ou portée insuffisante).' })).toBe(
      'integre',
    );
  });

  it('pas de repli : autre erreur, déjà réessayé, pas de jeton intégré, ou c’est déjà lui', () => {
    expect(jetonDeRepli({ ...base, erreur: null })).toBeNull();
    expect(jetonDeRepli({ ...base, erreur: 'Ville 3D : quota des tuiles Google atteint — la ville ne se charge plus.' })).toBeNull();
    expect(jetonDeRepli({ ...base, dejaReessaye: true })).toBeNull();
    expect(jetonDeRepli({ ...base, integre: '  ' })).toBeNull();
    expect(jetonDeRepli({ ...base, jetonSaisi: '', jetonUtilise: 'integre' })).toBeNull();
    expect(jetonDeRepli({ ...base, integre: 'saisi' })).toBeNull();
  });
});
