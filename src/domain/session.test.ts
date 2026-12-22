import { describe, expect, it } from 'vitest';
import { derive } from './match';
import { DEFAULT_COLORS } from './names';
import { confirmFlip, createMatch, leftTeam, renameTeams, scorePoint, toggleManualSwap, undoPoint } from './session';
import { DEFAULT_CONFIG } from './types';

const make = () =>
  createMatch(
    {
      names: { A: ['Ana', 'Bia'], B: ['Caio', 'Davi'] },
      colors: DEFAULT_COLORS,
      firstServer: 'A',
      config: DEFAULT_CONFIG,
    },
    'id-1',
    0,
  );

describe('sessão da partida', () => {
  it('inverter lados só troca a posição, sem mexer nos pontos', () => {
    let m = scorePoint(make(), 'A');
    m = toggleManualSwap(m);
    expect(leftTeam(m, false)).toBe('B');
    expect(m.rules.points).toEqual(['A']);
  });

  it('a virada confirmada e a troca manual se combinam', () => {
    let m = make();
    for (let i = 0; i < 3; i++) m = scorePoint(scorePoint(m, 'A'), 'B');
    expect(derive(m.rules).pendingSwitch).toBe(6);
    expect(scorePoint(m, 'A')).toBe(m);
    m = confirmFlip(m);
    expect(leftTeam(m, derive(m.rules).flipped)).toBe('B');
    m = toggleManualSwap(m);
    expect(leftTeam(m, derive(m.rules).flipped)).toBe('A');
    m = undoPoint(m);
    expect(derive(m.rules).flipped).toBe(false);
  });

  it('editar nomes limpa espaços e rejeita nome vazio', () => {
    const m = renameTeams(make(), { A: ['  Ana  Lu ', 'Bia'], B: ['Caio', 'Davi'] });
    expect(m.names.A[0]).toBe('Ana Lu');
    expect(renameTeams(m, { A: ['  ', 'Bia'], B: ['Caio', 'Davi'] })).toBe(m);
  });
});
