// Façades : extraction du plan d'une face murale et mise en page d'une façade procédurale (calculs purs).
// Repère local : x est, y haut, z sud.

const sous = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const scal = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const vect = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const norme = (a) => Math.hypot(a[0], a[1], a[2]);
const unitaire = (a) => {
  const n = norme(a);
  return n > 0 ? [a[0] / n, a[1] / n, a[2] / n] : [0, 0, 0];
};

/** Normale d'un anneau 3D (méthode de Newell), non normalisée : sa longueur vaut deux fois l'aire. */
export function normaleNewell(anneau) {
  const n = [0, 0, 0];
  for (let i = 0; i < anneau.length; i++) {
    const a = anneau[i];
    const b = anneau[(i + 1) % anneau.length];
    n[0] += (a[1] - b[1]) * (a[2] + b[2]);
    n[1] += (a[2] - b[2]) * (a[0] + b[0]);
    n[2] += (a[0] - b[0]) * (a[1] + b[1]);
  }
  return n;
}

/** Retire le dernier point s'il répète le premier (anneaux fermés des shapefiles). */
export function ouvrirAnneau(anneau) {
  if (anneau.length > 1) {
    const a = anneau[0];
    const b = anneau[anneau.length - 1];
    if (Math.abs(a[0] - b[0]) < 1e-9 && Math.abs(a[1] - b[1]) < 1e-9 && Math.abs(a[2] - b[2]) < 1e-9) return anneau.slice(0, -1);
  }
  return anneau;
}

/**
 * Plan d'une face murale. `exterieur` : un point à l'intérieur du bâtiment (centre du volume) ; la normale
 * est orientée vers l'extérieur (à l'opposé de ce point).
 * Axes du plan : `u` horizontal, de gauche à droite pour qui regarde la façade ; `v` vers le haut (dans le plan).
 * Rend { normale, u, v, origine, pts2D: [[s, t]…], largeur, hauteur, aire } avec origine = coin bas-gauche
 * du rectangle englobant (s = t = 0), s le long de u et t le long de v (m).
 */
export function planDeFace(anneau, centreVolume) {
  const pts = ouvrirAnneau(anneau);
  const n0 = normaleNewell(pts);
  const aire = norme(n0) / 2;
  let normale = unitaire(n0);
  const c = pts.reduce((m, p) => [m[0] + p[0] / pts.length, m[1] + p[1] / pts.length, m[2] + p[2] / pts.length], [0, 0, 0]);
  if (centreVolume && scal(sous(c, centreVolume), normale) < 0) normale = normale.map((x) => -x);
  // u = haut × n (horizontal) ; pour une face presque horizontale, u = est
  const haut = [0, 1, 0];
  let u = vect(haut, normale);
  if (norme(u) < 1e-6) u = [1, 0, 0];
  u = unitaire(u);
  const v = unitaire(vect(normale, u));
  const st = pts.map((p) => [scal(p, u), scal(p, v)]);
  const smin = Math.min(...st.map((q) => q[0]));
  const tmin = Math.min(...st.map((q) => q[1]));
  const smax = Math.max(...st.map((q) => q[0]));
  const tmax = Math.max(...st.map((q) => q[1]));
  const origine = [u[0] * smin + v[0] * tmin, u[1] * smin + v[1] * tmin, u[2] * smin + v[2] * tmin];
  // l'origine est dans le plan : on ajoute la composante normale
  const d = scal(pts[0], normale);
  const origine3D = [origine[0] + normale[0] * d, origine[1] + normale[1] * d, origine[2] + normale[2] * d];
  return {
    normale,
    u,
    v,
    origine: origine3D,
    pts2D: st.map(([s, t]) => [s - smin, t - tmin]),
    largeur: smax - smin,
    hauteur: tmax - tmin,
    aire,
  };
}

/** Point 3D d'une façade à la position (s, t) de son plan. */
export function pointDeFace(plan, s, t) {
  const { origine: o, u, v } = plan;
  return [o[0] + u[0] * s + v[0] * t, o[1] + u[1] * s + v[1] * t, o[2] + u[2] * s + v[2] * t];
}

/** Face murale ? (normale presque horizontale) */
export const estVerticale = (plan, tolerance = 0.2) => Math.abs(plan.normale[1]) < tolerance;

/** Point dans un polygone 2D (règle pair-impair). */
export function dansPolygone(p, poly) {
  let dedans = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i];
    const [xj, yj] = poly[j];
    if (yi > p[1] !== yj > p[1] && p[0] < ((xj - xi) * (p[1] - yi)) / (yj - yi) + xi) dedans = !dedans;
  }
  return dedans;
}

/** Hauteurs types des maisons bruxelloises du centre (m). */
export const ETAGES = { rdc: 4.0, etage: 3.1, corniche: 0.7, largeurTravee: 2.6, fenetreL: 1.15, fenetreH: 1.9, allege: 0.95 };

/**
 * Mise en page d'une façade procédurale. `poly` : contour de la face dans son plan (s, t en m, t = 0 en bas
 * du rectangle), `baseT` : hauteur au-dessus du sol de t = 0 (une face haute d'un bâtiment à gradins ne
 * commence pas au sol). Rend les rectangles { s, t, l, h } (m, coin bas-gauche) des fenêtres, portes,
 * vitrines et le niveau des bandeaux, en ne gardant que les ouvertures entièrement dans la face.
 */
export function miseEnPageFacade(poly, largeur, hauteur, baseT = 0, E = ETAGES) {
  const hautMur = baseT + hauteur;
  const travees = Math.max(1, Math.round(largeur / E.largeurTravee));
  const pas = largeur / travees;
  const fenetres = [];
  const vitrines = [];
  const portes = [];
  const bandeaux = [];
  const dedans = (r) =>
    [
      [r.s, r.t],
      [r.s + r.l, r.t],
      [r.s, r.t + r.h],
      [r.s + r.l, r.t + r.h],
    ].every((p) => dansPolygone(p, poly) || pointSurBord(p, poly));
  const rdc = hautMur >= 6 ? E.rdc : Math.min(E.rdc, hautMur * 0.6);
  // rez-de-chaussée : vitrines et une porte (si la face touche le sol)
  if (baseT < 0.5) {
    for (let i = 0; i < travees; i++) {
      const porte = i === travees - 1 && travees > 1;
      const l = porte ? Math.min(1.2, pas * 0.6) : pas * 0.72;
      const h = porte ? 2.5 : rdc - 1.1;
      const r = { s: i * pas + (pas - l) / 2, t: (porte ? 0.05 : 0.45) - baseT, l, h };
      if (dedans(r)) (porte ? portes : vitrines).push(r);
    }
    bandeaux.push(rdc - baseT);
  }
  // étages : une fenêtre par travée
  for (let z = rdc; z + E.allege + E.fenetreH + E.corniche * 0.5 <= hautMur; z += E.etage) {
    for (let i = 0; i < travees; i++) {
      const r = { s: i * pas + (pas - E.fenetreL) / 2, t: z + E.allege - baseT, l: E.fenetreL, h: E.fenetreH };
      if (r.t >= 0 && dedans(r)) fenetres.push(r);
    }
  }
  const corniche = hautMur - E.corniche - baseT;
  return { travees, pas, fenetres, vitrines, portes, bandeaux, corniche: corniche > 0 ? corniche : null };
}

function pointSurBord(p, poly, tol = 1e-6) {
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [ax, ay] = poly[j];
    const [bx, by] = poly[i];
    const l2 = (bx - ax) ** 2 + (by - ay) ** 2;
    const t = l2 > 0 ? Math.max(0, Math.min(1, ((p[0] - ax) * (bx - ax) + (p[1] - ay) * (by - ay)) / l2)) : 0;
    if (Math.hypot(ax + t * (bx - ax) - p[0], ay + t * (by - ay) - p[1]) < tol) return true;
  }
  return false;
}
