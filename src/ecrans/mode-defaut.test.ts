import { describe, expect, it } from 'vitest';
import { modeParDefaut } from './mode-defaut';

const QUEST = 'Mozilla/5.0 (X11; Linux x86_64; Quest 3) AppleWebKit/537.36 (KHTML, like Gecko) OculusBrowser/35.0 Chrome/126 VR Safari/537.36';
const TABLETTE = 'Mozilla/5.0 (Linux; Android 14; SM-X710) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126 Safari/537.36';

describe('modeParDefaut', () => {
  it('reprend le dernier mode choisi', () => {
    expect(modeParDefaut('arcade', TABLETTE)).toBe('arcade');
    expect(modeParDefaut('libre', QUEST)).toBe('libre');
    expect(modeParDefaut('streetview', TABLETTE)).toBe('streetview');
    expect(modeParDefaut('ville3d', QUEST)).toBe('ville3d');
    expect(modeParDefaut('quartierhd', TABLETTE)).toBe('quartierhd');
  });

  it('propose l’Arcade sur le Quest à la première visite (la course libre n’y a rien à faire)', () => {
    expect(modeParDefaut(null, QUEST)).toBe('arcade');
  });

  it('propose la course libre ailleurs à la première visite', () => {
    expect(modeParDefaut(null, TABLETTE)).toBe('libre');
    expect(modeParDefaut('nimporte', TABLETTE)).toBe('libre');
  });
});
