export type Couloir = -1 | 0 | 1;
export type TypeObjet = 'rocher' | 'barriere' | 'piece' | 'caisse' | 'creature';

export interface Objet {
  id: number;
  type: TypeObjet;
  couloir: Couloir;
  /** Distance (m) depuis le départ de la partie. */
  d: number;
  actif: boolean;
}

export interface Projectile {
  id: number;
  couloir: Couloir;
  /** Secondes avant de toucher le sol au niveau du coureur. */
  impactDans: number;
}

export interface Boss {
  pv: number;
  pvMax: number;
  couloir: Couloir;
  tempsRestantS: number;
  prochainTirS: number;
  prochainDeplacementS: number;
  projectiles: Projectile[];
}

export type Evenement =
  | { type: 'piece' }
  | { type: 'touche'; id: number }
  | { type: 'esquive' }
  | { type: 'tir' }
  | { type: 'boss-touche' }
  | { type: 'detruit'; objet: TypeObjet; id: number }
  | { type: 'boss-arrive' }
  | { type: 'boss-vaincu' }
  | { type: 'boss-parti' };

export interface EtatArcade {
  distanceM: number;
  couloir: Couloir;
  sautRestantS: number;
  trebucheRestantS: number;
  pieces: number;
  score: number;
  combo: number;
  multiplicateur: number;
  objets: Objet[];
  boss: Boss | null;
  bossVaincus: number;
  /** Évènements survenus pendant le dernier tick. */
  evenements: Evenement[];
}

export interface ResultatArcade {
  score: number;
  pieces: number;
  bossVaincus: number;
}
