/** Animations du coureur (le nom du clip glTF correspondant est dans CLIPS_COUREUR). */
export type NomAnimation = 'repos' | 'marche' | 'trot' | 'sprint' | 'saut-debut' | 'saut-boucle' | 'saut-fin' | 'touche';

export const CLIPS_COUREUR: Record<NomAnimation, string> = {
  repos: 'Idle_Loop',
  marche: 'Walk_Loop',
  trot: 'Jog_Fwd_Loop',
  sprint: 'Sprint_Loop',
  'saut-debut': 'Jump_Start',
  'saut-boucle': 'Jump_Loop',
  'saut-fin': 'Jump_Land',
  touche: 'Hit_Chest',
};

export interface EntreeAnimation {
  vitesseKmh: number;
  /** Avancement du saut en cours, de 0 (impulsion) à 1 (réception) ; null hors saut. */
  phaseSaut: number | null;
  /** Secondes depuis la dernière réception (Infinity si aucune). */
  depuisAtterrissageS: number;
  /** Secondes depuis le dernier choc (Infinity si aucun). */
  depuisToucheS: number;
  /** Animation de l'image précédente, pour éviter de clignoter autour d'un seuil de vitesse. */
  precedente?: NomAnimation;
}

export interface ChoixAnimation {
  nom: NomAnimation;
  /** Vitesse de lecture du clip (AnimationAction.timeScale). */
  vitesseLecture: number;
}

export const SEUILS_ANIMATION = {
  reposKmh: 0.3,
  marcheMaxKmh: 6,
  trotMaxKmh: 11,
  hysteresisKmh: 0.4,
  /** Part du saut jouée avec Jump_Start (impulsion, jambes repliées) avant de passer à Jump_Loop. */
  finImpulsion: 0.5,
  dureeReceptionS: 0.35,
  dureeToucheS: 0.4,
};

/** Vitesse naturelle de Walk_Loop (pied d'appui mesuré à ~0,98 m/s). */
const MARCHE_NATURELLE_KMH = 3.5;
/** Cadence (pas/min) des clips : 2 pas par cycle. */
const CADENCE_TROT = (2 / 0.933) * 60;
const CADENCE_SPRINT = (2 / 0.667) * 60;

const borner = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));

/** Cadence réaliste d'un coureur : ~155 pas/min à 8 km/h, ~185 à 20 km/h. */
export const cadence = (kmh: number) => borner(135 + 2.5 * kmh, 140, 200);

function allure(v: number, precedente: NomAnimation | undefined): 'repos' | 'marche' | 'trot' | 'sprint' {
  const s = SEUILS_ANIMATION;
  // L'allure en cours garde la main jusqu'à ce que la vitesse dépasse le seuil d'une marge.
  const marge = (seuil: number, allureBasse: NomAnimation, allureHaute: NomAnimation) =>
    precedente === allureBasse ? seuil + s.hysteresisKmh : precedente === allureHaute ? seuil - s.hysteresisKmh : seuil;
  if (v <= s.reposKmh) return 'repos';
  if (v < marge(s.marcheMaxKmh, 'marche', 'trot')) return 'marche';
  if (v < marge(s.trotMaxKmh, 'trot', 'sprint')) return 'trot';
  return 'sprint';
}

/**
 * Comment montrer un choc : au sol, tout le corps encaisse (clip « touche ») ;
 * en l'air, la séquence de saut garde les jambes et le choc se joue sur le haut du corps.
 */
export function reactionChoc(phaseSaut: number | null): 'corps-entier' | 'haut-du-corps' {
  return phaseSaut === null ? 'corps-entier' : 'haut-du-corps';
}

/**
 * Choisit l'animation du coureur. Les clips de course de la bibliothèque ont des foulées de jeu vidéo
 * (le trot « naturel » avancerait à ~20 km/h) : les caler exactement sur le sol donnerait un ralenti.
 * La vitesse de lecture suit donc une cadence réaliste ; seule la marche est calée pied à pied.
 */
export function choisirAnimation(e: EntreeAnimation): ChoixAnimation {
  const s = SEUILS_ANIMATION;
  if (e.phaseSaut !== null) {
    return e.phaseSaut < s.finImpulsion ? { nom: 'saut-debut', vitesseLecture: 1.6 } : { nom: 'saut-boucle', vitesseLecture: 1 };
  }
  if (e.depuisAtterrissageS < s.dureeReceptionS) return { nom: 'saut-fin', vitesseLecture: 1.8 };
  if (e.depuisToucheS < s.dureeToucheS) return { nom: 'touche', vitesseLecture: 0.85 };

  const v = Number.isFinite(e.vitesseKmh) ? e.vitesseKmh : 0;
  const nom = allure(v, e.precedente);
  switch (nom) {
    case 'repos':
      return { nom, vitesseLecture: 1 };
    case 'marche':
      return { nom, vitesseLecture: borner(v / MARCHE_NATURELLE_KMH, 0.5, 1.8) };
    case 'trot':
      return { nom, vitesseLecture: cadence(v) / CADENCE_TROT };
    case 'sprint':
      return { nom, vitesseLecture: cadence(v) / CADENCE_SPRINT };
  }
}
