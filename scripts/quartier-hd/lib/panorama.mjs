// Photos panoramiques 360° (équirectangulaires) : projection d'un point 3D dans l'image, poids d'une vue
// pour texturer une façade, et recalage de la pose sur la ligne d'horizon des toits (calculs purs).
// Repère local : x est, y haut, z sud. Cap : 0 = nord (−z), 90 = est (+x).

const rad = (d) => (d * Math.PI) / 180;
const deg = (r) => (r * 180) / Math.PI;

/**
 * Direction (repère local) → angles dans la caméra { az, el } (degrés) : `az` relatif au centre de l'image
 * (positif vers la droite), `el` au-dessus de l'horizon de la caméra.
 * Pose : { cap, tangage, roulis } en degrés (tangage > 0 : la caméra lève le nez ; roulis > 0 : penche à droite).
 */
export function anglesCamera(d, pose) {
  const c = rad(pose.cap);
  const avant = [Math.sin(c), 0, -Math.cos(c)];
  const droite = [Math.cos(c), 0, Math.sin(c)];
  let a = d[0] * avant[0] + d[2] * avant[2];
  let b = d[0] * droite[0] + d[2] * droite[2];
  let h = d[1];
  const p = rad(pose.tangage ?? 0);
  if (p) {
    const a2 = a * Math.cos(p) + h * Math.sin(p);
    h = -a * Math.sin(p) + h * Math.cos(p);
    a = a2;
  }
  const r = rad(pose.roulis ?? 0);
  if (r) {
    const b2 = b * Math.cos(r) + h * Math.sin(r);
    h = -b * Math.sin(r) + h * Math.cos(r);
    b = b2;
  }
  return { az: deg(Math.atan2(b, a)), el: deg(Math.atan2(h, Math.hypot(a, b))) };
}

/** Angles caméra → pixel (x, y) continu d'une image équirectangulaire largeur × hauteur (centre = cap). */
export function anglesVersPixel({ az, el }, largeur, hauteur) {
  let x = (az / 360 + 0.5) * largeur;
  x = ((x % largeur) + largeur) % largeur;
  return [x, (0.5 - el / 180) * hauteur];
}

/** Point 3D → pixel de la photo prise en `pose.position` (repère local). */
export function projeter(point, pose, largeur, hauteur) {
  const o = pose.position;
  return anglesVersPixel(anglesCamera([point[0] - o[0], point[1] - o[1], point[2] - o[2]], pose), largeur, hauteur);
}

/**
 * Poids d'une photo pour un texel de façade : vue de face et de près = fort ; vue rasante, lointaine ou de dos = 0.
 * `normale` : normale extérieure de la façade.
 */
export function poidsVue(point, normale, camera, { distanceMax = 30, cosMin = 0.2 } = {}) {
  const d = [camera[0] - point[0], camera[1] - point[1], camera[2] - point[2]];
  const dist = Math.hypot(d[0], d[1], d[2]);
  if (dist < 0.5 || dist > distanceMax) return 0;
  const cos = (d[0] * normale[0] + d[1] * normale[1] + d[2] * normale[2]) / dist;
  if (cos < cosMin) return 0;
  const proche = Math.max(dist, 4);
  return (cos * cos) / (proche * proche);
}

/** Les segments 2D [ax, az, bx, bz] et [cx, cz, dx, dz] se coupent-ils (strictement) ? */
export function segmentsSeCoupent(a, b, c, d) {
  const o = (p, q, r) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]);
  const d1 = o(c, d, a);
  const d2 = o(c, d, b);
  const d3 = o(a, b, c);
  const d4 = o(a, b, d);
  return d1 * d2 < 0 && d3 * d4 < 0;
}

/**
 * Ligne de ciel observée dans une photo (image réduite, RVB entrelacé) : pour chaque colonne, première ligne
 * (depuis le zénith) où l'on quitte le ciel — ciel = clair et sans contraste. -1 si la colonne n'a pas de
 * ciel net (bord flou, arbre, câbles).
 */
export function cielObserve(pixels, largeur, hauteur, { clarteMin = 120, gradientMax = 28 } = {}) {
  const lum = (x, y) => {
    const i = 3 * (y * largeur + x);
    return 0.299 * pixels[i] + 0.587 * pixels[i + 1] + 0.114 * pixels[i + 2];
  };
  const res = new Int32Array(largeur).fill(-1);
  const debut = Math.round(hauteur * 0.04); // sous le zénith (déformé, souvent le casque ou le bras)
  for (let x = 0; x < largeur; x++) {
    if (lum(x, debut) < clarteMin) continue;
    let y = debut;
    while (y < hauteur / 2 - 1) {
      const l = lum(x, y + 1);
      if (l < clarteMin || Math.abs(l - lum(x, y)) > gradientMax) break;
      y++;
    }
    if (y > debut + 2 && y < hauteur / 2 - 1) res[x] = y + 1;
  }
  return res;
}

/**
 * Ligne de ciel prévue par le modèle : pour chaque colonne, la ligne la plus haute atteinte par les points
 * du contour des toits (`points` : Float64Array x, y, z…). -1 si rien dans la colonne.
 */
export function cielPrevu(points, pose, largeur, hauteur) {
  const res = new Float64Array(largeur).fill(Infinity);
  const o = pose.position;
  for (let i = 0; i < points.length; i += 3) {
    const [x, y] = anglesVersPixel(
      anglesCamera([points[i] - o[0], points[i + 1] - o[1], points[i + 2] - o[2]], pose),
      largeur,
      hauteur,
    );
    const c = Math.floor(x) % largeur;
    if (y < res[c]) res[c] = y;
  }
  return Array.from(res, (v) => (Number.isFinite(v) ? v : -1));
}

/** Écart moyen (pixels, borné) entre ciel observé et prévu, sur les colonnes renseignées des deux côtés. */
export function ecartCiel(observe, prevu, plafond = 20) {
  let somme = 0;
  let n = 0;
  for (let x = 0; x < observe.length; x++) {
    if (observe[x] < 0 || prevu[x] < 0) continue;
    somme += Math.min(plafond, Math.abs(observe[x] - prevu[x]));
    n++;
  }
  return n >= observe.length * 0.15 ? somme / n : Infinity;
}

/**
 * Recalage de la pose d'une photo : descente par coordonnées sur (dx, dz, cap, hauteur, tangage, roulis)
 * qui minimise l'écart entre ciel observé et ciel prévu. `cout(pose)` est fourni par l'appelant.
 * Rend { pose, cout }.
 */
export function recaler(poseInitiale, cout, { bornesM = 6, bornesCap = 10, bornesH = [1.0, 3.2], bornesAngle = 6, iterations = 6 } = {}) {
  const p0 = poseInitiale;
  let meilleure = { ...p0, position: [...p0.position] };
  let meilleurCout = cout(meilleure);
  const pas = { dx: 1.5, dz: 1.5, cap: 3, h: 0.4, tangage: 1.5, roulis: 1.5 };
  const appliquer = (pose, cle, delta) => {
    const q = { ...pose, position: [...pose.position] };
    if (cle === 'dx') q.position[0] += delta;
    else if (cle === 'dz') q.position[2] += delta;
    else if (cle === 'h') q.position[1] += delta;
    else q[cle] += delta;
    return q;
  };
  const valide = (q) =>
    Math.abs(q.position[0] - p0.position[0]) <= bornesM &&
    Math.abs(q.position[2] - p0.position[2]) <= bornesM &&
    Math.abs(q.cap - p0.cap) <= bornesCap &&
    q.position[1] - p0.sol >= bornesH[0] &&
    q.position[1] - p0.sol <= bornesH[1] &&
    Math.abs(q.tangage) <= bornesAngle &&
    Math.abs(q.roulis) <= bornesAngle;
  for (let it = 0; it < iterations; it++) {
    for (const cle of Object.keys(pas)) {
      for (;;) {
        let ameliore = false;
        for (const signe of [-1, 1]) {
          const q = appliquer(meilleure, cle, signe * pas[cle]);
          if (!valide(q)) continue;
          const c = cout(q);
          if (c < meilleurCout - 1e-6) {
            meilleure = q;
            meilleurCout = c;
            ameliore = true;
            break;
          }
        }
        if (!ameliore) break;
      }
    }
    for (const cle of Object.keys(pas)) pas[cle] /= 2;
  }
  return { pose: meilleure, cout: meilleurCout };
}
