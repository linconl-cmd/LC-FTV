import { describe, expect, it } from 'vitest';
import { acceptTap, TAP_LOCK_MS } from './tapGuard';

describe('trava de toque', () => {
  it('aceita o primeiro toque', () => {
    expect(acceptTap(1000, null)).toBe(true);
  });
  it('ignora toques por 600 ms após um ponto', () => {
    expect(TAP_LOCK_MS).toBe(600);
    expect(acceptTap(1599, 1000)).toBe(false);
    expect(acceptTap(1600, 1000)).toBe(true);
  });
});
