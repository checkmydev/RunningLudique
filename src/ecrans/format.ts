import { estResultatTrajet, type ResultatMode } from '../seance/types';

const deuxChiffres = (n: number) => n.toString().padStart(2, '0');

export function formaterDuree(secondes: number): string {
  const total = Math.max(0, Math.floor(Number.isFinite(secondes) ? secondes : 0));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  return h > 0 ? `${h}:${deuxChiffres(m)}:${deuxChiffres(s)}` : `${m}:${deuxChiffres(s)}`;
}

export function formaterDistance(metres: number): string {
  if (!Number.isFinite(metres) || metres < 0) return '0 m';
  const r = Math.round(metres);
  return r < 1000 ? `${r} m` : `${(r / 1000).toFixed(2).replace('.', ',')} km`;
}

export function formaterAllure(distanceM: number, dureeS: number): string {
  if (distanceM < 10 || dureeS <= 0) return '—';
  const secParKm = Math.round(dureeS / (distanceM / 1000));
  if (secParKm > 30 * 60) return '—';
  return `${Math.floor(secParKm / 60)}:${deuxChiffres(secParKm % 60)} /km`;
}

/** Kilomètres courts : une décimale sous 100 km, entiers au-delà (« 12,4 », « 304 »). */
export function formaterKm(metres: number): string {
  const km = Number.isFinite(metres) ? Math.max(0, metres) / 1000 : 0;
  return km < 99.95 ? km.toFixed(1).replace('.', ',') : Math.round(km).toString();
}

/** Ligne de résultat du mode, pour l'historique et l'écran de fin. */
export function libelleResultat(r: ResultatMode | undefined): string {
  if (!r) return '';
  if (estResultatTrajet(r)) {
    const nom = r.type === 'ville3d' ? 'Ville 3D' : 'Street View';
    return `${nom} — ${r.trajet} : +${formaterKm(r.gainM)} km (${formaterKm(r.parcoursM)} / ${formaterKm(r.totalM)} km)`;
  }
  return `Arcade ${r.score} pts`;
}

/** Texte saisi par l'utilisateur (noms de lieux) inséré dans du HTML. */
export function echapper(t: string): string {
  return t.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}
