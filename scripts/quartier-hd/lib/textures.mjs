// Textures procédurales en SVG (rendues par sharp) : façades, murs de contexte, revêtements du sol.
// Tout est déterministe (générateur pseudo-aléatoire graine fixe).
import { miseEnPageFacade } from './facade.mjs';

/** Générateur pseudo-aléatoire (mulberry32). */
export function aleatoire(graine) {
  let a = graine >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Empreinte numérique d'un texte (graine stable). */
export function empreinte(texte) {
  let h = 2166136261;
  for (const c of String(texte)) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return h >>> 0;
}

/** Enduits, pierres et briques des maisons du centre de Bruxelles. */
const ENDUITS = ['#ece5d6', '#e4dccb', '#d9ccb2', '#e7d9bd', '#d6b98f', '#cfc8bb', '#c9d0cf', '#e3cbb8', '#f0ece4'];
const BRIQUES = ['#9a4c36', '#8a412e', '#a65a40', '#7b3d2f'];
const PIERRE_BASE = '#8f8a82';

/** Couleur de façade d'un bâtiment (stable). */
export function teinteBatiment(id) {
  const r = aleatoire(empreinte(id));
  const brique = r() < 0.25;
  const palette = brique ? BRIQUES : ENDUITS;
  return { fond: palette[Math.floor(r() * palette.length)], brique, encadrement: r() < 0.5 ? '#f4f1ea' : '#d9d4c9' };
}

const f = (x) => x.toFixed(1);

/**
 * Façade procédurale en SVG : `plan` (contour pts2D, largeur, hauteur), `baseT` (hauteur de t = 0 au-dessus
 * du sol), `densite` (px/m). Fond, soubassement, bandeaux, corniche, fenêtres à encadrement, vitrines, porte.
 */
export function svgFacade(plan, baseT, densite, teinte, graine) {
  const L = Math.max(1, Math.ceil(plan.largeur * densite));
  const H = Math.max(1, Math.ceil(plan.hauteur * densite));
  const r = aleatoire(graine);
  const px = (s) => s * densite;
  const py = (t) => H - t * densite; // t vers le haut, y image vers le bas
  const mise = miseEnPageFacade(plan.pts2D, plan.largeur, plan.hauteur, baseT);
  let s = `<svg xmlns="http://www.w3.org/2000/svg" width="${L}" height="${H}" viewBox="0 0 ${L} ${H}">`;
  s += `<defs><linearGradient id="v" x1="0" y1="0" x2="0.3" y2="1"><stop offset="0" stop-color="#5d6b78"/><stop offset="0.55" stop-color="#2d3640"/><stop offset="1" stop-color="#1d242b"/></linearGradient>`;
  s += `<linearGradient id="vt" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#3a4550"/><stop offset="1" stop-color="#151a1f"/></linearGradient>`;
  s += `<filter id="g"><feTurbulence type="fractalNoise" baseFrequency="${(0.9 / Math.max(densite / 20, 0.5)).toFixed(3)}" numOctaves="3" seed="${graine % 1000}"/><feColorMatrix type="saturate" values="0"/><feComponentTransfer><feFuncA type="linear" slope="0.10"/></feComponentTransfer></filter></defs>`;
  s += `<rect width="${L}" height="${H}" fill="${teinte.fond}"/>`;
  if (teinte.brique) {
    // assises de briques (joints clairs)
    const assise = 0.075 * densite;
    if (assise >= 1.5) for (let y = H; y > 0; y -= assise) s += `<line x1="0" y1="${f(y)}" x2="${L}" y2="${f(y)}" stroke="#c9b9a6" stroke-opacity="0.35" stroke-width="${f(Math.max(0.5, densite * 0.01))}"/>`;
  }
  // soubassement en pierre bleue au rez-de-chaussée
  if (baseT < 0.5) s += `<rect x="0" y="${f(py(0.6 - baseT))}" width="${L}" height="${f(0.6 * densite + 2)}" fill="${PIERRE_BASE}"/>`;
  for (const b of mise.bandeaux) s += `<rect x="0" y="${f(py(b + 0.12))}" width="${L}" height="${f(0.25 * densite)}" fill="${teinte.encadrement}" fill-opacity="0.85"/>`;
  if (mise.corniche !== null) {
    s += `<rect x="0" y="${f(py(mise.corniche + 0.7))}" width="${L}" height="${f(0.55 * densite)}" fill="${teinte.encadrement}"/>`;
    s += `<rect x="0" y="${f(py(mise.corniche + 0.15))}" width="${L}" height="${f(0.12 * densite)}" fill="#000" fill-opacity="0.18"/>`;
  }
  const cadre = 0.09 * densite;
  for (const w of mise.fenetres) {
    const x = px(w.s);
    const y = py(w.t + w.h);
    const l = w.l * densite;
    const h = w.h * densite;
    s += `<rect x="${f(x - cadre)}" y="${f(y - cadre)}" width="${f(l + 2 * cadre)}" height="${f(h + 2 * cadre)}" fill="${teinte.encadrement}"/>`;
    s += `<rect x="${f(x)}" y="${f(y)}" width="${f(l)}" height="${f(h)}" fill="url(#v)"/>`;
    // croisée et reflet
    s += `<line x1="${f(x + l / 2)}" y1="${f(y)}" x2="${f(x + l / 2)}" y2="${f(y + h)}" stroke="${teinte.encadrement}" stroke-width="${f(cadre * 0.6)}"/>`;
    s += `<line x1="${f(x)}" y1="${f(y + h * 0.3)}" x2="${f(x + l)}" y2="${f(y + h * 0.3)}" stroke="${teinte.encadrement}" stroke-width="${f(cadre * 0.5)}"/>`;
    if (r() < 0.35) s += `<rect x="${f(x + l * 0.06)}" y="${f(y + h * 0.35)}" width="${f(l * 0.88)}" height="${f(h * 0.6)}" fill="#efe9dc" fill-opacity="0.45"/>`; // rideau
    s += `<rect x="${f(x - cadre * 1.2)}" y="${f(y + h + cadre)}" width="${f(l + 2.4 * cadre)}" height="${f(cadre * 1.3)}" fill="#bdb6aa"/>`; // appui
  }
  for (const w of mise.vitrines) {
    const x = px(w.s);
    const y = py(w.t + w.h);
    const l = w.l * densite;
    const h = w.h * densite;
    const teinteEnseigne = ['#2f4a3a', '#5a2a2a', '#23344f', '#3b3b3b', '#6b4b23'][Math.floor(r() * 5)];
    s += `<rect x="${f(x - cadre)}" y="${f(y - 0.55 * densite)}" width="${f(l + 2 * cadre)}" height="${f(0.5 * densite)}" fill="${teinteEnseigne}"/>`;
    s += `<rect x="${f(x - cadre)}" y="${f(y - cadre)}" width="${f(l + 2 * cadre)}" height="${f(h + 2 * cadre)}" fill="#2a2a2a"/>`;
    s += `<rect x="${f(x)}" y="${f(y)}" width="${f(l)}" height="${f(h)}" fill="url(#vt)"/>`;
    s += `<rect x="${f(x + l * 0.05)}" y="${f(y + h * 0.55)}" width="${f(l * 0.9)}" height="${f(h * 0.4)}" fill="#c9b48a" fill-opacity="0.35"/>`;
  }
  for (const w of mise.portes) {
    s += `<rect x="${f(px(w.s) - cadre)}" y="${f(py(w.t + w.h) - cadre)}" width="${f(w.l * densite + 2 * cadre)}" height="${f(w.h * densite + cadre)}" fill="${teinte.encadrement}"/>`;
    s += `<rect x="${f(px(w.s))}" y="${f(py(w.t + w.h))}" width="${f(w.l * densite)}" height="${f(w.h * densite)}" fill="${r() < 0.5 ? '#3c2a20' : '#1f3328'}"/>`;
  }
  s += `<rect width="${L}" height="${H}" filter="url(#g)"/>`;
  return { svg: `${s}</svg>`, largeur: L, hauteur: H };
}

/** Mur de pignon / cour : brique ou enduit simple, avec grain. */
export function svgMurSimple(largeurPx, hauteurPx, teinte, densite) {
  let s = `<svg xmlns="http://www.w3.org/2000/svg" width="${largeurPx}" height="${hauteurPx}">`;
  s += `<filter id="g"><feTurbulence type="fractalNoise" baseFrequency="0.35" numOctaves="3" seed="3"/><feColorMatrix type="saturate" values="0"/><feComponentTransfer><feFuncA type="linear" slope="0.14"/></feComponentTransfer></filter>`;
  s += `<rect width="100%" height="100%" fill="${teinte.brique ? teinte.fond : '#b9b1a3'}"/>`;
  const assise = 0.075 * densite;
  if (assise >= 1.5) for (let y = hauteurPx; y > 0; y -= assise) s += `<line x1="0" y1="${f(y)}" x2="${largeurPx}" y2="${f(y)}" stroke="#000" stroke-opacity="0.12" stroke-width="0.6"/>`;
  return `${s}<rect width="100%" height="100%" filter="url(#g)"/></svg>`;
}

/**
 * Motif répétable pour les bâtiments de contexte : 2 travées × 2 étages (5,2 × 6,2 m) sur 256 × 304 px.
 * Le rez-de-chaussée n'est pas distingué (texture répétée verticalement).
 */
export const MOTIF_CONTEXTE = { largeurM: 5.2, hauteurM: 6.2, largeurPx: 256, hauteurPx: 304 };
export function svgMotifContexte(fond, encadrement) {
  const { largeurM, hauteurM, largeurPx: L, hauteurPx: H } = MOTIF_CONTEXTE;
  const d = L / largeurM;
  let s = `<svg xmlns="http://www.w3.org/2000/svg" width="${L}" height="${H}">`;
  s += `<defs><linearGradient id="v" x1="0" y1="0" x2="0.3" y2="1"><stop offset="0" stop-color="#5d6b78"/><stop offset="1" stop-color="#232a31"/></linearGradient>`;
  s += `<filter id="g"><feTurbulence type="fractalNoise" baseFrequency="0.25" numOctaves="2" seed="7" stitchTiles="stitch"/><feColorMatrix type="saturate" values="0"/><feComponentTransfer><feFuncA type="linear" slope="0.10"/></feComponentTransfer></filter></defs>`;
  s += `<rect width="${L}" height="${H}" fill="${fond}"/>`;
  for (let e = 0; e < 2; e++)
    for (let t = 0; t < 2; t++) {
      const x = (t * 2.6 + 0.72) * d;
      const y = H - (e * 3.1 + 0.95 + 1.9) * d;
      s += `<rect x="${f(x - 4)}" y="${f(y - 4)}" width="${f(1.15 * d + 8)}" height="${f(1.9 * d + 8)}" fill="${encadrement}"/>`;
      s += `<rect x="${f(x)}" y="${f(y)}" width="${f(1.15 * d)}" height="${f(1.9 * d)}" fill="url(#v)"/>`;
      s += `<line x1="${f(x + 0.575 * d)}" y1="${f(y)}" x2="${f(x + 0.575 * d)}" y2="${f(y + 1.9 * d)}" stroke="${encadrement}" stroke-width="2.5"/>`;
    }
  return `${s}<rect width="${L}" height="${H}" filter="url(#g)"/></svg>`;
}

/** Revêtements répétables (512 px) : taille couverte en m, et SVG. */
export const TAILLE_DETAIL_M = { asphalte: 2, paves: 1.6, dalles: 2.4, bordure: 1.2 };
export function svgRevetement(classe) {
  const N = 512;
  const r = aleatoire(empreinte(classe));
  let s = `<svg xmlns="http://www.w3.org/2000/svg" width="${N}" height="${N}">`;
  const grain = (freq, alpha, graine = 1) =>
    `<filter id="g${graine}" x="0" y="0" width="100%" height="100%"><feTurbulence type="fractalNoise" baseFrequency="${freq}" numOctaves="4" seed="${graine}" stitchTiles="stitch"/><feColorMatrix type="saturate" values="0"/><feComponentTransfer><feFuncA type="linear" slope="${alpha}"/></feComponentTransfer></filter>`;
  if (classe === 'paves') {
    // pavés en grès / porphyre gris-bleu, rangées décalées (≈ 10 × 14 cm), joints sombres
    const px = N / TAILLE_DETAIL_M.paves;
    const h = 0.1 * px;
    s += `<defs>${grain(0.08, 0.35, 2)}</defs><rect width="${N}" height="${N}" fill="#4b4943"/>`;
    const rangs = Math.round(N / h);
    const hh = N / rangs;
    for (let i = 0; i < rangs; i++) {
      let x = (i % 2) * 0.07 * px - 0.07 * px;
      while (x < N) {
        const l = (0.12 + r() * 0.05) * px;
        const g = 92 + Math.floor(r() * 38);
        const teinte = `rgb(${g},${g - 2 + Math.floor(r() * 4)},${g + 4})`;
        const draw = (dx) => (s += `<rect x="${f(x + 1.4 + dx)}" y="${f(i * hh + 1.4)}" width="${f(l - 2.8)}" height="${f(hh - 2.8)}" rx="${f(hh * 0.22)}" fill="${teinte}"/>`);
        draw(0);
        if (x + l > N) draw(-N); // raccord horizontal
        x += l;
      }
    }
    s += `<rect width="${N}" height="${N}" filter="url(#g2)"/>`;
  } else if (classe === 'dalles') {
    // dalles de béton 30 × 30 cm, gris clair
    const px = N / TAILLE_DETAIL_M.dalles;
    const c = 0.3 * px;
    s += `<defs>${grain(0.12, 0.25, 3)}</defs><rect width="${N}" height="${N}" fill="#8e8b85"/>`;
    for (let y = 0; y < N - 1; y += c)
      for (let x = 0; x < N - 1; x += c) {
        const g = 150 + Math.floor(r() * 22);
        s += `<rect x="${f(x + 1)}" y="${f(y + 1)}" width="${f(c - 2)}" height="${f(c - 2)}" fill="rgb(${g},${g - 3},${g - 8})"/>`;
      }
    s += `<rect width="${N}" height="${N}" filter="url(#g3)"/>`;
  } else if (classe === 'bordure') {
    // pierre bleue (petit granit)
    s += `<defs>${grain(0.2, 0.45, 4)}</defs><rect width="${N}" height="${N}" fill="#6d6f72"/>`;
    for (let x = 0; x < N; x += N / 3) s += `<line x1="${f(x)}" y1="0" x2="${f(x)}" y2="${N}" stroke="#3b3c3e" stroke-width="2"/>`;
    s += `<rect width="${N}" height="${N}" filter="url(#g4)"/>`;
  } else {
    s += `<defs>${grain(0.5, 0.5, 5)}</defs><rect width="${N}" height="${N}" fill="#4a4a4c"/><rect width="${N}" height="${N}" filter="url(#g5)"/>`;
  }
  return `${s}</svg>`;
}
