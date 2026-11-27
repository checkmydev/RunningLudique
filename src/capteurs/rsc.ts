/** Décode la caractéristique RSC Measurement (0x2A53). */
export function decoderRscMesure(dv: DataView): { vitesseKmh: number } | null {
  if (dv.byteLength < 3) return null;
  const vitesseMs = dv.getUint16(1, true) / 256;
  return { vitesseKmh: Math.round(vitesseMs * 3.6 * 100) / 100 };
}
