import { describe, expect, it } from 'vitest';
import { contrastRatio, readableText } from './colors';
import { DEFAULT_COLORS } from './names';

describe('cores', () => {
  it('escolhe texto legível', () => {
    expect(readableText('#000000')).toBe('#ffffff');
    expect(readableText('#ffff00')).toBe('#000000');
  });
  it('as cores padrão têm bom contraste com o texto', () => {
    for (const c of Object.values(DEFAULT_COLORS)) {
      expect(contrastRatio(c, readableText(c))).toBeGreaterThanOrEqual(4.5);
    }
  });
});
