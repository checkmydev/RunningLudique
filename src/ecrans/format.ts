const deuxChiffres = (n: number) => n.toString().padStart(2, '0');

export function formaterDuree(secondes: number): string {
  const total = Math.floor(secondes);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  return h > 0 ? `${h}:${deuxChiffres(m)}:${deuxChiffres(s)}` : `${m}:${deuxChiffres(s)}`;
}

export function formaterDistance(metres: number): string {
  return metres < 1000 ? `${Math.round(metres)} m` : `${(metres / 1000).toFixed(2).replace('.', ',')} km`;
}

export function formaterAllure(distanceM: number, dureeS: number): string {
  if (distanceM < 10 || dureeS <= 0) return '—';
  const secParKm = Math.round(dureeS / (distanceM / 1000));
  return `${Math.floor(secParKm / 60)}:${deuxChiffres(secParKm % 60)} /km`;
}
