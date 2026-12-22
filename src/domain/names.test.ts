import { describe, expect, it } from 'vitest';
import { cleanName, colorsDiffer, isValidName, nameKey, normalizeConfig } from './names';
import { DEFAULT_CONFIG } from './types';

describe('nomes', () => {
  it('remove espaços extras', () => {
    expect(cleanName('  Ana   Maria  ')).toBe('Ana Maria');
  });

  it('limita a 15 caracteres', () => {
    expect(cleanName('Maria Aparecida Souza')).toBe('Maria Aparecida');
    expect(cleanName('Maria Aparecida Souza').length).toBeLessThanOrEqual(15);
  });

  it('não deixa espaço sobrando depois de cortar', () => {
    expect(cleanName('Maria Aparecid Souza')).toBe('Maria Aparecid');
  });

  it('nome só com espaços é inválido', () => {
    expect(isValidName('   ')).toBe(false);
    expect(isValidName(' A ')).toBe(true);
  });

  it('chave ignora acento, caixa e espaços', () => {
    expect(nameKey(' João ')).toBe(nameKey('joao'));
    expect(nameKey('JOÃO')).toBe('joao');
  });
});

describe('configuração', () => {
  it('usa os padrões', () => {
    expect(normalizeConfig(null)).toEqual(DEFAULT_CONFIG);
    expect(DEFAULT_CONFIG).toMatchObject({
      pointsToWin: 18,
      winByTwo: true,
      maxPoints: null,
      switchEvery: 6,
      speak: true,
    });
  });

  it('descarta valores inválidos', () => {
    const c = normalizeConfig({ pointsToWin: -3, switchEvery: 2.5, maxPoints: 10 });
    expect(c.pointsToWin).toBe(18);
    expect(c.switchEvery).toBe(6);
    expect(c.maxPoints).toBeNull(); // 10 <= 18
  });

  it('aceita limite maior que os pontos para vencer e 0 para desligar a troca', () => {
    const c = normalizeConfig({ maxPoints: 21, switchEvery: 0 });
    expect(c.maxPoints).toBe(21);
    expect(c.switchEvery).toBe(0);
  });
});

describe('cores', () => {
  it('não permite cores iguais', () => {
    expect(colorsDiffer('#0f7a3a', '#0F7A3A')).toBe(false);
    expect(colorsDiffer('#0f7a3a', '#1750c8')).toBe(true);
  });
});
