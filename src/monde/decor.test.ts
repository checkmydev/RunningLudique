import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { Decor } from './decor';

describe('Decor', () => {
  it('recycle les objets pour qu’ils restent dans la bande visible', () => {
    const d = new Decor(() => 0.5);
    d.avancer(250);
    d.avancer(3.3);
    const zs = d.positionsZ();
    expect(zs.length).toBeGreaterThan(50);
    expect(zs.every((z) => z <= 10 && z > -90)).toBe(true);
  });

  it('ignore les distances non finies', () => {
    const d = new Decor(() => 0.5);
    const avant = d.positionsZ();
    d.avancer(NaN);
    d.avancer(Infinity);
    expect(d.positionsZ()).toEqual(avant);
  });

  it('passthrough : sol masqué, chemin translucide, seuls les éléments proches du chemin restent', () => {
    let i = 0;
    const d = new Decor(() => ((i = (i * 7 + 3) % 17) / 17)); // tirages variés et reproductibles
    const tailles = () => {
      const visibles: number[] = [];
      const m = new THREE.Matrix4();
      const echelle = new THREE.Vector3();
      d.groupe.traverse((o) => {
        if (!(o instanceof THREE.InstancedMesh)) return;
        for (let k = 0; k < o.count; k++) {
          o.getMatrixAt(k, m);
          echelle.setFromMatrixScale(m);
          visibles.push(echelle.x);
        }
      });
      return visibles;
    };
    const avant = tailles().filter((t) => t > 0).length;
    d.definirPassthrough(true);
    expect(d.sol.visible).toBe(false);
    expect(d.chemin.material.transparent).toBe(true);
    expect(d.chemin.material.opacity).toBeLessThan(1);
    const pendant = tailles().filter((t) => t > 0).length;
    expect(pendant).toBeGreaterThan(0);
    expect(pendant).toBeLessThan(avant);
    d.avancer(5); // reste vrai quand le décor défile
    expect(tailles().filter((t) => t > 0).length).toBeLessThan(avant);

    d.definirPassthrough(false);
    expect(d.sol.visible).toBe(true);
    expect(d.chemin.material.opacity).toBe(1);
    expect(tailles().filter((t) => t > 0).length).toBe(avant);
  });
});
