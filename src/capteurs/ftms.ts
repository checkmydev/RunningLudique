export interface DonneesTapis {
  vitesseKmh: number | null;
  inclinaisonPct: number | null;
}

/** Décode la caractéristique FTMS Treadmill Data (0x2ACD). */
export function decoderTreadmillData(dv: DataView): DonneesTapis {
  let o = 0;
  const flags = dv.getUint16(o, true);
  o += 2;

  let vitesseKmh: number | null = null;
  if ((flags & 0x0001) === 0) {
    vitesseKmh = dv.getUint16(o, true) / 100;
    o += 2;
  }
  if (flags & 0x0002) o += 2; // vitesse moyenne
  if (flags & 0x0004) o += 3; // distance totale (uint24)

  let inclinaisonPct: number | null = null;
  if (flags & 0x0008) {
    inclinaisonPct = dv.getInt16(o, true) / 10;
    o += 4; // inclinaison + angle de rampe
  }
  return { vitesseKmh, inclinaisonPct };
}
