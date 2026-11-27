export interface DonneesTapis {
  vitesseKmh: number | null;
  inclinaisonPct: number | null;
}

/** Décode la caractéristique FTMS Treadmill Data (0x2ACD). Une trame tronquée donne les champs déjà lus. */
export function decoderTreadmillData(dv: DataView): DonneesTapis {
  let vitesseKmh: number | null = null;
  let inclinaisonPct: number | null = null;
  if (dv.byteLength < 2) return { vitesseKmh, inclinaisonPct };

  let o = 0;
  const flags = dv.getUint16(o, true);
  o += 2;

  if ((flags & 0x0001) === 0) {
    if (dv.byteLength < o + 2) return { vitesseKmh, inclinaisonPct };
    vitesseKmh = dv.getUint16(o, true) / 100;
    o += 2;
  }
  if (flags & 0x0002) o += 2; // vitesse moyenne
  if (flags & 0x0004) o += 3; // distance totale (uint24)

  if (flags & 0x0008) {
    if (dv.byteLength < o + 2) return { vitesseKmh, inclinaisonPct };
    inclinaisonPct = dv.getInt16(o, true) / 10;
  }
  return { vitesseKmh, inclinaisonPct };
}
