import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import {
  ajusterLevee,
  ECARTS_SONDES_SOL,
  solLePlusBas,
  autreVue,
  coureurVisible,
  departRayon,
  directionCap,
  DRONE,
  ecartAngle,
  LEVEE_OCCULTATION_M,
  lisserCap,
  poseCamera,
  rapprocher,
  RAYON_AU_DESSUS_M,
  RAYON_HAUT_M,
  rotationYDuCap,
  SOL_PERDU_S,
  SOL_SUPPOSE_M,
  SolLisse,
  YEUX_M,
} from './suivi';

describe('directionCap', () => {
  it('nord = −z, est = +x, sud = +z, ouest = −x', () => {
    const n = directionCap(0);
    expect(n.x).toBeCloseTo(0);
    expect(n.z).toBeCloseTo(-1);
    expect(directionCap(90).x).toBeCloseTo(1);
    expect(directionCap(180).z).toBeCloseTo(1);
    expect(directionCap(270).x).toBeCloseTo(-1);
  });

  it('la rotation Y tourne l’avant (−z) d’un objet vers le cap', () => {
    for (const cap of [0, 45, 90, 200]) {
      const a = rotationYDuCap(cap);
      // rotation Y de (0, 0, −1) : (−sin a, 0, −cos a)
      const d = directionCap(cap);
      expect(-Math.sin(a)).toBeCloseTo(d.x);
      expect(-Math.cos(a)).toBeCloseTo(d.z);
    }
  });
});

describe('poseCamera', () => {
  const p = { x: 10, y: 50, z: -20 };

  it('vue drone : juste derrière, haut au-dessus, regard plongeant vers l’avant', () => {
    const { position, cible } = poseCamera(p, 90, 'drone'); // vers l'est
    expect(position.x).toBeCloseTo(10 - DRONE.recul);
    expect(position.y).toBeCloseTo(50 + DRONE.hauteur);
    expect(position.z).toBeCloseTo(-20);
    expect(cible.x).toBeGreaterThan(p.x);
    expect(cible.y).toBeLessThan(position.y);
  });

  it('vue drone vers le nord : la caméra est au sud (z plus grand)', () => {
    const { position } = poseCamera(p, 0, 'drone');
    expect(position.z).toBeCloseTo(-20 + DRONE.recul);
    expect(position.x).toBeCloseTo(10);
  });

  it('vue coureur : à hauteur des yeux, regard horizontal vers le cap', () => {
    const { position, cible } = poseCamera(p, 180, 'coureur'); // vers le sud
    expect(position).toEqual({ x: 10, y: 50 + YEUX_M, z: -20 });
    expect(cible.y).toBeCloseTo(position.y);
    expect(cible.z).toBeGreaterThan(position.z);
  });

  it('vue drone plongeante : la caméra est bien plus haute que reculée, la visée reste proche du coureur', () => {
    expect(DRONE.hauteur).toBeGreaterThanOrEqual(2 * DRONE.recul);
    expect(DRONE.viseeAvant).toBeLessThanOrEqual(15);
  });

  // FOV de l'appli : 75° en portrait, 60° en paysage (voir SceneVille.redimensionner)
  for (const [nom, fov, aspect] of [
    ['portrait', 75, 800 / 1280],
    ['paysage', 60, 1280 / 800],
  ] as const) {
    for (const cap of [0, 90, 225]) {
      it(`vue drone (${nom}, cap ${cap}°) : le coureur est dans le tiers bas de l'image, centré`, () => {
        const { position, cible } = poseCamera(p, cap, 'drone');
        const cam = new THREE.PerspectiveCamera(fov, aspect, 0.3, 4000);
        cam.position.set(position.x, position.y, position.z);
        cam.lookAt(cible.x, cible.y, cible.z);
        cam.updateMatrixWorld();
        // pieds, milieu et tête du coureur (agrandi ×1,5 en vue drone : ~2,6 m)
        for (const h of [0, 1.3, 2.6]) {
          const ndc = new THREE.Vector3(p.x, p.y + h, p.z).project(cam);
          expect(ndc.y).toBeGreaterThan(-0.8);
          expect(ndc.y).toBeLessThan(-0.1);
          expect(Math.abs(ndc.x)).toBeLessThan(0.5);
          expect(ndc.z).toBeLessThan(1); // devant la caméra, dans le frustum
        }
      });
    }
  }

  it('levée tant que le sol est inconnu', () => {
    expect(poseCamera(p, 0, 'drone', 60).position.y).toBeCloseTo(50 + DRONE.hauteur + 60);
    expect(poseCamera(p, 0, 'coureur', 60).position.y).toBeCloseTo(50 + YEUX_M + 60);
  });
});

describe('lissage du cap', () => {
  it('écart le plus court', () => {
    expect(ecartAngle(350, 10)).toBeCloseTo(20);
    expect(ecartAngle(10, 350)).toBeCloseTo(-20);
    expect(ecartAngle(0, 180)).toBeCloseTo(180);
    expect(ecartAngle(90, 90)).toBeCloseTo(0);
  });

  it('passe par 0° sans faire le tour', () => {
    const v = lisserCap(355, 5, 0.1, 0.6);
    expect(v === 355 || v > 355 || v < 5).toBe(true);
    expect(ecartAngle(355, v)).toBeGreaterThan(0);
    expect(ecartAngle(355, v)).toBeLessThan(10);
  });

  it('converge vers la cible et reste dans [0, 360)', () => {
    let c = 350;
    for (let i = 0; i < 100; i++) c = lisserCap(c, 20, 1 / 30);
    expect(Math.abs(ecartAngle(c, 20))).toBeLessThan(0.5);
    expect(c).toBeGreaterThanOrEqual(0);
    expect(c).toBeLessThan(360);
  });

  it('virage adouci : une image ne tourne que d’une fraction', () => {
    const c = lisserCap(0, 90, 1 / 60, 0.6);
    expect(c).toBeGreaterThan(0);
    expect(c).toBeLessThan(5);
  });
});

describe('rapprocher', () => {
  it('lissage exponentiel d’un point', () => {
    const a = { x: 0, y: 0, z: 0 };
    const b = { x: 10, y: 20, z: -30 };
    const m = rapprocher(a, b, 0.5, 0.5);
    expect(m.x).toBeCloseTo(10 * (1 - Math.exp(-1)));
    expect(rapprocher(a, b, 100, 0.5).y).toBeCloseTo(20);
    expect(rapprocher(a, b, 0, 0.5)).toEqual(a);
  });
});

describe('SolLisse', () => {
  it('part d’une supposition, prend la première mesure telle quelle', () => {
    const s = new SolLisse();
    expect(s.hauteur).toBe(SOL_SUPPOSE_M);
    expect(s.estConnu).toBe(false);
    s.mesurer(null, 0.1);
    expect(s.hauteur).toBe(SOL_SUPPOSE_M);
    s.mesurer(92, 0.1);
    expect(s.estConnu).toBe(true);
    expect(s.hauteur).toBe(92);
  });

  it('lisse les mesures suivantes et garde la dernière valeur sans mesure', () => {
    const s = new SolLisse(0, 0.35);
    s.mesurer(100, 0.1);
    s.mesurer(110, 0.1);
    expect(s.hauteur).toBeGreaterThan(100);
    expect(s.hauteur).toBeLessThan(105);
    const avant = s.hauteur;
    s.mesurer(null, 0.5);
    expect(s.hauteur).toBe(avant);
    expect(s.sansMesureS).toBeCloseTo(0.5);
    s.mesurer(NaN, 0.5);
    expect(s.hauteur).toBe(avant);
  });

  it('décalage au recentrage', () => {
    const s = new SolLisse(0);
    s.mesurer(80, 0.1);
    s.decaler(-0.3);
    expect(s.hauteur).toBeCloseTo(79.7);
  });

  it('départ du rayon : très haut tant que le sol est inconnu ou perdu, juste au-dessus sinon', () => {
    const s = new SolLisse(60);
    expect(departRayon(s)).toBe(60 + RAYON_HAUT_M);
    s.mesurer(80, 0.1);
    expect(departRayon(s)).toBe(80 + RAYON_AU_DESSUS_M);
    s.mesurer(null, SOL_PERDU_S + 0.1);
    expect(departRayon(s)).toBe(80 + RAYON_HAUT_M);
  });
});

describe('ajusterLevee', () => {
  it('monte en douceur vers la levée maximale quand un bâtiment cache le coureur', () => {
    let l = 0;
    l = ajusterLevee(l, true, 0.25);
    expect(l).toBeGreaterThan(0);
    expect(l).toBeLessThan(LEVEE_OCCULTATION_M);
    for (let i = 0; i < 40; i++) l = ajusterLevee(l, true, 0.25);
    expect(l).toBeCloseTo(LEVEE_OCCULTATION_M, 1);
  });

  it('redescend quand la vue est dégagée, sans jamais dépasser les bornes', () => {
    let l = LEVEE_OCCULTATION_M;
    for (let i = 0; i < 40; i++) {
      l = ajusterLevee(l, false, 0.25);
      expect(l).toBeGreaterThanOrEqual(0);
      expect(l).toBeLessThanOrEqual(LEVEE_OCCULTATION_M);
    }
    expect(l).toBeCloseTo(0, 1);
  });
});

describe('vue première personne', () => {
  it('le coureur n’est visible qu’en vue drone sur écran', () => {
    expect(coureurVisible('drone', 'ecran')).toBe(true);
    expect(coureurVisible('coureur', 'ecran')).toBe(false);
    expect(coureurVisible('drone', 'vr')).toBe(false);
    expect(coureurVisible('coureur', 'vr')).toBe(false);
  });

  it('bascule entre les deux vues', () => {
    expect(autreVue('drone')).toBe('coureur');
    expect(autreVue('coureur')).toBe('drone');
  });
});

describe('sol sous les arbres', () => {
  it('garde l’impact le plus bas de tous les rayons (la chaussée, pas la cime)', () => {
    // rayon central : cime à 72 m puis rien ; rayon latéral : chaussée à 61 m
    expect(solLePlusBas([[72], [72.5, 64], [61], []])).toBe(61);
  });

  it('aucun impact : null', () => {
    expect(solLePlusBas([[], []])).toBeNull();
    expect(solLePlusBas([])).toBeNull();
  });

  it('cinq sondes : le centre et quatre points autour, à 3 m', () => {
    expect(ECARTS_SONDES_SOL).toHaveLength(5);
    expect(ECARTS_SONDES_SOL[0]).toEqual({ x: 0, z: 0 });
    for (const e of ECARTS_SONDES_SOL.slice(1)) expect(Math.hypot(e.x, e.z)).toBeCloseTo(3);
  });
});
