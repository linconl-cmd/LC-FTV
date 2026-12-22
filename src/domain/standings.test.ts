import { describe, expect, it } from 'vitest';
import { inFilter } from './dateFilters';
import { DEFAULT_COLORS } from './names';
import type { MatchRecord } from './record';
import { computeStandings, topRows } from './standings';
import { DEFAULT_CONFIG } from './types';
import { mix } from './testUtils';

const NOW = new Date(2026, 11, 22, 15, 0).getTime(); // 22/12/2026
const day = (d: number, h = 12, m = 11) => new Date(2026, m, d, h).getTime();

const NAMES: Record<string, string> = { a: 'Ana', b: 'Bia', c: 'Caio', d: 'Davi', e: 'Eva', f: 'Fabio' };

interface R {
  id: string;
  A: [string, string];
  B: [string, string];
  a: number;
  b: number;
  at?: number;
  status?: 'finished' | 'abandoned';
}

function rec({ id, A, B, a, b, at = day(22), status = 'finished' }: R): MatchRecord {
  return {
    id,
    status,
    startedAt: at - 60_000,
    endedAt: at,
    names: { A: [NAMES[A[0]] as string, NAMES[A[1]] as string], B: [NAMES[B[0]] as string, NAMES[B[1]] as string] },
    players: { A, B },
    colors: DEFAULT_COLORS,
    firstServer: 'A',
    config: DEFAULT_CONFIG,
    points: mix(a, b),
    confirmedSwitches: [],
  };
}

describe('filtros de data', () => {
  it('hoje, este mês e geral', () => {
    expect(inFilter(day(22, 8), 'today', NOW)).toBe(true);
    expect(inFilter(day(21), 'today', NOW)).toBe(false);
    expect(inFilter(day(1), 'month', NOW)).toBe(true);
    expect(inFilter(day(30, 12, 10), 'month', NOW)).toBe(false);
    expect(inFilter(day(30, 12, 10), 'all', NOW)).toBe(true);
    // mesmo mês, outro ano
    expect(inFilter(new Date(2025, 11, 22).getTime(), 'month', NOW)).toBe(false);
  });
});

describe('classificação de duplas', () => {
  it('vitória vale 3 e derrota 0, com jogos, vitórias, derrotas e saldo', () => {
    const rows = computeStandings([rec({ id: '1', A: ['a', 'b'], B: ['c', 'd'], a: 18, b: 10 })], 'pairs', 'all', NOW);
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({ name: 'Ana e Bia', games: 1, wins: 1, losses: 0, diff: 8, score: 3, position: 1 });
    expect(rows[1]).toMatchObject({ name: 'Caio e Davi', games: 1, wins: 0, losses: 1, diff: -8, score: 0, position: 2 });
  });

  it('Ana/Bia e Bia/Ana são a mesma dupla', () => {
    const rows = computeStandings(
      [
        rec({ id: '1', A: ['a', 'b'], B: ['c', 'd'], a: 18, b: 10, at: day(20) }),
        rec({ id: '2', A: ['d', 'c'], B: ['b', 'a'], a: 12, b: 18, at: day(21) }),
      ],
      'pairs',
      'all',
      NOW,
    );
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({ name: 'Ana e Bia', games: 2, wins: 2, score: 6, pointsFor: 36, pointsAgainst: 22 });
  });

  it('desempate: saldo de pontos', () => {
    // as duas duplas vencem 1 jogo; a de Eva/Fabio com saldo maior
    const rows = computeStandings(
      [
        rec({ id: '1', A: ['a', 'b'], B: ['c', 'd'], a: 18, b: 16 }), // Ana/Bia +2
        rec({ id: '2', A: ['e', 'f'], B: ['c', 'd'], a: 18, b: 5 }), // Eva/Fabio +13
      ],
      'pairs',
      'all',
      NOW,
    );
    expect(rows.map((r) => r.name).slice(0, 2)).toEqual(['Eva e Fabio', 'Ana e Bia']);
  });

  it('desempate: pontos feitos, quando o saldo é igual', () => {
    const rows = computeStandings(
      [
        rec({ id: '1', A: ['a', 'b'], B: ['c', 'd'], a: 18, b: 10 }), // +8, 18 feitos
        rec({ id: '2', A: ['e', 'f'], B: ['c', 'd'], a: 25, b: 17 }), // +8, 25 feitos
      ],
      'pairs',
      'all',
      NOW,
    );
    expect(rows[0]?.name).toBe('Eva e Fabio');
    expect(rows[1]?.name).toBe('Ana e Bia');
    expect(rows[0]?.position).toBe(1);
    expect(rows[1]?.position).toBe(2);
  });

  it('empate total divide a posição', () => {
    const rows = computeStandings(
      [
        rec({ id: '1', A: ['a', 'b'], B: ['c', 'd'], a: 18, b: 10 }),
        rec({ id: '2', A: ['e', 'f'], B: ['c', 'd'], a: 18, b: 10 }),
      ],
      'pairs',
      'all',
      NOW,
    );
    expect(rows.map((r) => r.position)).toEqual([1, 1, 3]);
  });

  it('só entram partidas terminadas', () => {
    const rows = computeStandings(
      [
        rec({ id: '1', A: ['a', 'b'], B: ['c', 'd'], a: 18, b: 10 }),
        rec({ id: '2', A: ['a', 'b'], B: ['c', 'd'], a: 9, b: 3, status: 'abandoned' }),
        rec({ id: '3', A: ['a', 'b'], B: ['c', 'd'], a: 10, b: 5 }), // marcada como terminada, mas sem vencedor
      ],
      'pairs',
      'all',
      NOW,
    );
    expect(rows.find((r) => r.name === 'Ana e Bia')?.games).toBe(1);
  });

  it('aplica o filtro de data', () => {
    const recs = [
      rec({ id: '1', A: ['a', 'b'], B: ['c', 'd'], a: 18, b: 10, at: day(22) }),
      rec({ id: '2', A: ['a', 'b'], B: ['c', 'd'], a: 18, b: 10, at: day(3) }),
      rec({ id: '3', A: ['a', 'b'], B: ['c', 'd'], a: 18, b: 10, at: day(15, 12, 10) }),
    ];
    const games = (f: 'today' | 'month' | 'all') => computeStandings(recs, 'pairs', f, NOW)[0]?.games;
    expect(games('today')).toBe(1);
    expect(games('month')).toBe(2);
    expect(games('all')).toBe(3);
  });

  it('é calculada das partidas: excluir uma partida muda a tabela', () => {
    const recs = [
      rec({ id: '1', A: ['a', 'b'], B: ['c', 'd'], a: 18, b: 10 }),
      rec({ id: '2', A: ['a', 'b'], B: ['c', 'd'], a: 18, b: 10 }),
    ];
    expect(computeStandings(recs, 'pairs', 'all', NOW)[0]?.score).toBe(6);
    expect(computeStandings(recs.slice(1), 'pairs', 'all', NOW)[0]?.score).toBe(3);
  });

  it('tabela vazia sem partidas', () => {
    expect(computeStandings([], 'pairs', 'all', NOW)).toEqual([]);
  });
});

describe('classificação de jogadores', () => {
  it('cada jogador soma pelo time em que jogou', () => {
    const rows = computeStandings(
      [
        rec({ id: '1', A: ['a', 'b'], B: ['c', 'd'], a: 18, b: 10, at: day(20) }),
        rec({ id: '2', A: ['a', 'c'], B: ['b', 'd'], a: 12, b: 18, at: day(21) }), // Ana perde, Bia ganha
      ],
      'players',
      'all',
      NOW,
    );
    const by = (n: string) => rows.find((r) => r.name === n);
    expect(by('Ana')).toMatchObject({ games: 2, wins: 1, losses: 1, score: 3, diff: 8 - 6 });
    expect(by('Bia')).toMatchObject({ games: 2, wins: 2, score: 6 });
    expect(by('Caio')).toMatchObject({ wins: 0, losses: 2 });
    expect(rows[0]?.name).toBe('Bia');
  });

  it('o mesmo jogador (ID) não conta duas vezes na mesma partida', () => {
    const rows = computeStandings([rec({ id: '1', A: ['a', 'a'], B: ['c', 'd'], a: 18, b: 10 })], 'players', 'all', NOW);
    expect(rows.find((r) => r.name === 'Ana')?.games).toBe(1);
  });
});

describe('compartilhar tabela', () => {
  it('leva os 10 primeiros', () => {
    const recs = Array.from({ length: 12 }, (_, i) => {
      const x = String.fromCharCode(103 + i); // g..r
      NAMES[x] = `J${x}`;
      return rec({ id: `p${i}`, A: [x, 'a'], B: ['c', 'd'], a: 18, b: 10 });
    });
    const rows = computeStandings(recs, 'pairs', 'all', NOW);
    expect(rows.length).toBeGreaterThan(10);
    expect(topRows(rows)).toHaveLength(10);
  });
});
