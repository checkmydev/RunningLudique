import * as THREE from 'three';
import { describe, expect, it, vi } from 'vitest';
import { Animateur, modelesDesactives } from './modeles';

function personnage() {
  const os = new THREE.Bone();
  os.name = 'os';
  const mesh = new THREE.SkinnedMesh(new THREE.BoxGeometry(), new THREE.MeshBasicMaterial());
  mesh.add(os);
  mesh.bind(new THREE.Skeleton([os]));
  const racine = new THREE.Group();
  racine.add(mesh);
  const piste = new THREE.NumberKeyframeTrack('os.position[y]', [0, 1], [0, 1]);
  const clips = ['Idle', 'Bite'].map((n) => new THREE.AnimationClip(n, 1, [piste]));
  return { racine, mesh, clips };
}

describe('modelesDesactives', () => {
  it('ne coupe les modèles qu’avec ?modeles=0', () => {
    expect(modelesDesactives('?modeles=0')).toBe(true);
    expect(modelesDesactives('?x=1&modeles=0')).toBe(true);
    expect(modelesDesactives('')).toBe(false);
    expect(modelesDesactives('?modeles=1')).toBe(false);
  });
});

describe('Animateur', () => {
  it('relance un geste ponctuel déjà en cours', () => {
    const { racine, clips } = personnage();
    const a = new Animateur(racine, clips);
    a.jouer('Idle');
    a.ponctuel('Bite', 'Idle');
    a.mettreAJour(0.5);
    expect(a.action('Bite')!.time).toBeCloseTo(0.5);
    a.ponctuel('Bite', 'Idle');
    expect(a.action('Bite')!.time).toBe(0);
    a.detruire();
  });

  it('libère les squelettes du clone à la destruction', () => {
    const { racine, mesh, clips } = personnage();
    const liberer = vi.spyOn(mesh.skeleton, 'dispose');
    const a = new Animateur(racine, clips);
    a.jouer('Idle');
    a.detruire();
    expect(liberer).toHaveBeenCalled();
  });
});
