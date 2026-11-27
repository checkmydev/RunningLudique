import { describe, expect, it } from 'vitest';
import { decoderTreadmillData } from './ftms';

const trame = (octets: number[]) => new DataView(new Uint8Array(octets).buffer);

describe('decoderTreadmillData', () => {
  it('lit vitesse et inclinaison en sautant la distance', () => {
    // flags 0x000C : vitesse présente (bit0=0), distance (bit2), inclinaison (bit3)
    const r = decoderTreadmillData(
      trame([0x0c, 0x00, 0x1a, 0x04, 0xd2, 0x04, 0x00, 0x14, 0x00, 0x00, 0x00]),
    );
    expect(r.vitesseKmh).toBe(10.5);
    expect(r.inclinaisonPct).toBe(2);
  });

  it('gère une inclinaison négative', () => {
    const r = decoderTreadmillData(trame([0x08, 0x00, 0x00, 0x00, 0xf1, 0xff, 0x00, 0x00]));
    expect(r.vitesseKmh).toBe(0);
    expect(r.inclinaisonPct).toBe(-1.5);
  });

  it('renvoie une vitesse nulle (absente) quand More Data vaut 1', () => {
    const r = decoderTreadmillData(trame([0x01, 0x00]));
    expect(r.vitesseKmh).toBeNull();
    expect(r.inclinaisonPct).toBeNull();
  });

  it('saute la vitesse moyenne', () => {
    // flags 0x000A : vitesse, vitesse moyenne, inclinaison
    const r = decoderTreadmillData(
      trame([0x0a, 0x00, 0xe8, 0x03, 0x00, 0x00, 0x0a, 0x00, 0x00, 0x00]),
    );
    expect(r.vitesseKmh).toBe(10);
    expect(r.inclinaisonPct).toBe(1);
  });

  it('ignore une trame sans flags complets', () => {
    expect(decoderTreadmillData(trame([0x0c]))).toEqual({ vitesseKmh: null, inclinaisonPct: null });
  });

  it('ignore une vitesse tronquée', () => {
    expect(decoderTreadmillData(trame([0x0c, 0x00, 0x1a]))).toEqual({ vitesseKmh: null, inclinaisonPct: null });
  });

  it('garde la vitesse quand l’inclinaison est tronquée', () => {
    const r = decoderTreadmillData(trame([0x08, 0x00, 0xe8, 0x03, 0x0a]));
    expect(r.vitesseKmh).toBe(10);
    expect(r.inclinaisonPct).toBeNull();
  });
});
