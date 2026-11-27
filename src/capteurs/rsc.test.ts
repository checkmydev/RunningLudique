import { describe, expect, it } from 'vitest';
import { decoderRscMesure } from './rsc';

const trame = (octets: number[]) => new DataView(new Uint8Array(octets).buffer);

describe('decoderRscMesure', () => {
  it('convertit 2,5 m/s en 9 km/h', () => {
    expect(decoderRscMesure(trame([0x00, 0x80, 0x02, 0xa0]))?.vitesseKmh).toBe(9);
  });

  it('ignore les champs optionnels', () => {
    const avecFoulee = trame([0x03, 0x00, 0x03, 0xb4, 0x64, 0x00, 0x10, 0x27, 0x00, 0x00]);
    expect(decoderRscMesure(avecFoulee)?.vitesseKmh).toBe(10.8);
  });

  it('renvoie null pour une trame tronquée', () => {
    expect(decoderRscMesure(trame([0x00, 0x80]))).toBeNull();
  });
});
