// Paramètres du quartier « Grand-Place » (deux îlots le long du début du trajet Bruxelles → Paris).
export const QUARTIER = {
  id: 'grand-place',
  nom: 'Rue du Marché au Charbon (îlots Midi–Pierres et Amigo–Lombard)',
  /** Trajet prédéfini (même requête que src/streetview/itineraire.ts). */
  depart: { lat: 50.8467, lon: 4.3525 },
  arrivee: { lat: 48.853, lon: 2.3499 },
  /** Portion du trajet suivie en boucle par le coureur (m depuis la Grand-Place). */
  segment: { debutM: 95, finM: 255 },
  /**
   * Points (Lambert 72) à l'intérieur des deux îlots retenus : au nord de la rue du Marché au Charbon
   * (entre rue du Midi et rue des Pierres) et au sud (entre rue de l'Amigo, rue du Lombard et rue du Midi).
   */
  graines: [
    { nom: 'Îlot Midi–Pierres', x: 148720, y: 170700 },
    { nom: 'Îlot Amigo–Lombard', x: 148735, y: 170635 },
  ],
  /** Bâtiments de contexte (volumes simples) : centre à moins de cette distance du segment. */
  contexteM: 75,
  /** Emprise téléchargée (Lambert 72, m). */
  emprise: { xmin: 148540, ymin: 170540, xmax: 148920, ymax: 170800 },
  /** Photos Panoramax : 360° seulement, à moins de cette distance d'une façade des îlots. */
  photosM: 14,
};
