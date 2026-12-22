import { describe, expect, it } from 'vitest';
import { canInstallUpdate, shouldConfirmLeave } from './update';

const base = { updateWaiting: true, matchActive: false, online: true };

describe('atualização do app', () => {
  it('instala fora de partida e com internet', () => {
    expect(canInstallUpdate(base)).toBe(true);
  });
  it('nunca durante uma partida', () => {
    expect(canInstallUpdate({ ...base, matchActive: true })).toBe(false);
  });
  it('não instala sem internet', () => {
    expect(canInstallUpdate({ ...base, online: false })).toBe(false);
  });
  it('não há o que instalar sem versão nova', () => {
    expect(canInstallUpdate({ ...base, updateWaiting: false })).toBe(false);
  });
  it('confirma a saída só durante a partida', () => {
    expect(shouldConfirmLeave(true)).toBe(true);
    expect(shouldConfirmLeave(false)).toBe(false);
  });
});
