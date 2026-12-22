import { describe, expect, it } from 'vitest';
import { addPoint, derive, undo } from './match';
import { getScore } from './score';
import { getServer } from './serve';
import { DEFAULT_CONFIG } from './types';
import { getWinner } from './winner';
import { mix, pts, state } from './testUtils';

describe('placar', () => {
  it('calcula o placar a partir da lista de pontos', () => {
    expect(getScore(pts('AAB'))).toEqual({ A: 2, B: 1 });
    expect(getScore([])).toEqual({ A: 0, B: 0 });
  });
});

describe('saque', () => {
  it('antes do primeiro ponto saca a dupla escolhida', () => {
    expect(getServer([], 'A')).toBe('A');
    expect(getServer([], 'B')).toBe('B');
  });

  it('quem faz o ponto passa a sacar', () => {
    expect(getServer(pts('B'), 'A')).toBe('B');
    expect(getServer(pts('BA'), 'B')).toBe('A');
  });

  it('continua sacando se já sacava', () => {
    expect(getServer(pts('AA'), 'A')).toBe('A');
    expect(getServer(pts('BBB'), 'B')).toBe('B');
  });
});

describe('vitória', () => {
  const cfg = DEFAULT_CONFIG;

  it('vence em 18 x 16', () => {
    expect(getWinner(mix(18, 16), cfg)).toBe('A');
  });

  it('o jogo continua em 18 x 17', () => {
    expect(getWinner(mix(18, 17), cfg)).toBeNull();
  });

  it('continua até abrir 2 de diferença (20 x 18)', () => {
    expect(getWinner(mix(19, 18), cfg)).toBeNull();
    expect(getWinner(mix(20, 18), cfg)).toBe('A');
  });

  it('B também vence', () => {
    expect(getWinner(mix(10, 18), cfg)).toBe('B');
  });

  it('sem diferença de 2, vence em 18 x 17', () => {
    expect(getWinner(mix(18, 17), { ...cfg, winByTwo: false })).toBe('A');
  });

  it('o limite máximo encerra mesmo sem 2 de diferença', () => {
    const c = { ...cfg, maxPoints: 20 };
    expect(getWinner(mix(19, 19), c)).toBeNull();
    expect(getWinner(mix(20, 19), c)).toBe('A');
    expect(getWinner(mix(19, 20), c)).toBe('B');
  });

  it('sem limite, o jogo segue além de 20', () => {
    expect(getWinner(mix(21, 20), cfg)).toBeNull();
    expect(getWinner(mix(22, 20), cfg)).toBe('A');
  });

  it('pontos sobrando depois do fim não mudam o vencedor', () => {
    const p = [...mix(18, 0), ...pts('BBBBBBBBBBBBBBBBBBB')];
    expect(getWinner(p, cfg)).toBe('A');
  });
});

describe('bloqueio depois do fim e do alerta', () => {
  it('não aceita pontos depois do fim', () => {
    const s = state(mix(18, 16));
    expect(derive(s).finished).toBe(true);
    expect(addPoint(s, 'B')).toBe(s);
    expect(addPoint(s, 'A')).toBe(s);
  });

  it('não aceita pontos com a virada pendente', () => {
    const s = state(mix(3, 3));
    expect(derive(s).pendingSwitch).toBe(6);
    expect(addPoint(s, 'A')).toBe(s);
  });

  it('aceita pontos normalmente no meio do jogo', () => {
    const s = addPoint(state(pts('A')), 'B');
    expect(s.points).toEqual(['A', 'B']);
  });
});

describe('desfazer', () => {
  it('no meio do jogo remove o último ponto', () => {
    const s = undo(state(pts('AAB')));
    expect(s.points).toEqual(['A', 'A']);
    expect(derive(s).server).toBe('A');
  });

  it('devolve o saque a quem sacava antes', () => {
    const s = undo(state(pts('AB'), { firstServer: 'B' }));
    expect(derive(s).server).toBe('A');
    expect(derive(undo(s)).server).toBe('B');
  });

  it('no 0 x 0 não faz nada', () => {
    const s = state([]);
    expect(undo(s)).toBe(s);
    expect(undo(s).points).toEqual([]);
  });

  it('depois da vitória reabre o jogo', () => {
    const s = undo(state(mix(18, 16)));
    const d = derive(s);
    expect(d.finished).toBe(false);
    expect(d.winner).toBeNull();
    expect(addPoint(s, 'B').points.length).toBe(s.points.length + 1);
  });

  it('sem limite de vezes: volta até o 0 x 0', () => {
    let s = state(mix(5, 4));
    for (let i = 0; i < 20; i++) s = undo(s);
    expect(s.points).toEqual([]);
  });
});
