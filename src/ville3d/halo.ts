import * as THREE from 'three';

/** Vue drone : coureur agrandi et halo au sol pour le repérer de haut. */
export const ECHELLE_COUREUR_DRONE = 1.5;
const HALO_DIAMETRE_M = 2.5;
const HALO_COULEUR = 0xff5a36;

/** Disque lumineux doux (dégradé radial) posé sous le coureur : non éclairé, caché par les bâtiments. */
export function creerHalo(): THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial> {
  const toile = document.createElement('canvas');
  toile.width = toile.height = 64;
  const ctx = toile.getContext('2d');
  if (ctx) {
    const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
    g.addColorStop(0, 'rgba(255,255,255,0.95)');
    g.addColorStop(0.45, 'rgba(255,255,255,0.6)');
    g.addColorStop(0.75, 'rgba(255,255,255,0.25)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 64, 64);
  }
  const texture = new THREE.CanvasTexture(toile);
  texture.colorSpace = THREE.SRGBColorSpace;
  const halo = new THREE.Mesh(
    new THREE.PlaneGeometry(HALO_DIAMETRE_M, HALO_DIAMETRE_M),
    new THREE.MeshBasicMaterial({
      map: texture,
      color: HALO_COULEUR,
      transparent: true,
      depthWrite: false,
      depthTest: true,
      fog: false,
      toneMapped: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    }),
  );
  halo.rotation.x = -Math.PI / 2;
  halo.position.y = 0.12;
  halo.renderOrder = 2; // après les tuiles (opaques)
  return halo;
}

