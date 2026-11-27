/** Boîte englobante minimale (compatible avec THREE.Box3). */
export interface Boite {
  min: { x: number; y: number; z: number };
  max: { x: number; y: number; z: number };
}

/** Taille voulue d'un modèle, en mètres. Une seule cote suffit ; avec hauteur + largeur, l'échelle n'est plus uniforme. */
export interface Cible {
  hauteur?: number;
  largeur?: number;
  /** Plus grande dimension. */
  taille?: number;
}

export interface Normalisation {
  echelle: { x: number; y: number; z: number };
  /** Décalage (après échelle) qui pose le modèle au sol (y = 0) et le centre en x et z. */
  decalage: { x: number; y: number; z: number };
}

/** Calcule l'échelle et le décalage qui donnent au modèle la taille voulue, posé au sol et centré. */
export function normaliser(boite: Boite, cible: Cible): Normalisation {
  const l = boite.max.x - boite.min.x;
  const h = boite.max.y - boite.min.y;
  const p = boite.max.z - boite.min.z;
  const ratio = (voulu: number, actuel: number) => (actuel > 1e-6 ? voulu / actuel : 1);
  let sx: number;
  let sy: number;
  if (cible.hauteur !== undefined && cible.largeur !== undefined) {
    sx = ratio(cible.largeur, l);
    sy = ratio(cible.hauteur, h);
  } else if (cible.hauteur !== undefined) {
    sx = sy = ratio(cible.hauteur, h);
  } else if (cible.largeur !== undefined) {
    sx = sy = ratio(cible.largeur, l);
  } else if (cible.taille !== undefined) {
    sx = sy = ratio(cible.taille, Math.max(l, h, p));
  } else {
    sx = sy = 1;
  }
  const sz = cible.hauteur !== undefined && cible.largeur !== undefined ? Math.min(sx, sy) : sx;
  return {
    echelle: { x: sx, y: sy, z: sz },
    decalage: {
      x: -((boite.min.x + boite.max.x) / 2) * sx,
      y: -boite.min.y * sy,
      z: -((boite.min.z + boite.max.z) / 2) * sz,
    },
  };
}
