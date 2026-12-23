import { describe, expect, it } from 'vitest';
import { DEFAULT_COLORS } from './names';
import { playerReport } from './playerStats';
import type { MatchRecord } from './record';
import { computeStandings } from './standings';
import { mix } from './testUtils';
import { DEFAULT_CONFIG } from './types';

const NOW = new Date(2026, 11, 22, 15, 0).getTime();
const day = (d: number, h = 12, m = 11) => new Date(2026, m, d, h).getTime();
const NAMES: Record<string, string> = { a: 'Ana', b: 'Bia', c: 'Caio', d: 'Davi', e: 'Eva' };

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

describe('desempenho do jogador', () => {
  const records = [
    rec({ id: '1', A: ['a', 'b'], B: ['c', 'd'], a: 18, b: 10, at: day(22, 10) }), // Ana e Bia vencem
    rec({ id: '2', A: ['a', 'c'], B: ['b', 'd'], a: 12, b: 18, at: day(22, 11) }), // Ana e Caio perdem
    rec({ id: '3', A: ['a', 'b'], B: ['c', 'e'], a: 18, b: 16, at: day(22, 12) }), // Ana e Bia vencem de novo
    rec({ id: '4', A: ['a', 'd'], B: ['b', 'c'], a: 5, b: 3, at: day(22, 13), status: 'abandoned' }), // não conta
    rec({ id: '5', A: ['a', 'b'], B: ['c', 'd'], a: 18, b: 0, at: day(20) }), // outro dia
  ];

  it('lista as partidas terminadas do jogador, da mais nova para a mais antiga', () => {
    const r = playerReport(records, 'a', 'today', NOW);
    expect(r.games.map((g) => g.id)).toEqual(['3', '2', '1']);
    expect(r.games[0]).toMatchObject({ partner: { id: 'b', name: 'Bia' }, opponents: 'Caio e Eva', pointsFor: 18, pointsAgainst: 16, won: true });
    expect(r.games[1]).toMatchObject({ partner: { id: 'c', name: 'Caio' }, pointsFor: 12, pointsAgainst: 18, won: false });
  });

  it('a vitória vale para os dois da dupla e os pontos são os do placar da dupla', () => {
    const ana = playerReport(records, 'a', 'today', NOW).summary;
    const bia = playerReport(records, 'b', 'today', NOW).summary;
    expect(ana).toMatchObject({ games: 3, wins: 2, losses: 1, pointsFor: 18 + 12 + 18, pointsAgainst: 10 + 18 + 16, score: 6 });
    // Bia: ganhou 1 e 3, e no jogo 2 estava no time que venceu (18x12)
    expect(bia).toMatchObject({ games: 3, wins: 3, losses: 0, score: 9 });
    expect(ana.diff).toBe(ana.pointsFor - ana.pointsAgainst);
  });

  it('mostra com quem jogou, com vitórias e derrotas', () => {
    const { partners } = playerReport(records, 'a', 'today', NOW);
    expect(partners).toEqual([
      { key: 'b', name: 'Bia', games: 2, wins: 2, losses: 0 },
      { key: 'c', name: 'Caio', games: 1, wins: 0, losses: 1 },
    ]);
  });

  it('respeita o período', () => {
    expect(playerReport(records, 'a', 'today', NOW).summary.games).toBe(3);
    expect(playerReport(records, 'a', 'all', NOW).summary.games).toBe(4);
  });

  it('jogador sem partidas devolve tudo zerado', () => {
    const r = playerReport(records, 'z', 'all', NOW);
    expect(r.games).toEqual([]);
    expect(r.summary).toMatchObject({ games: 0, wins: 0, losses: 0, pointsFor: 0, pointsAgainst: 0, diff: 0, score: 0 });
  });

  it('bate com a classificação de jogadores (mesmas regras)', () => {
    for (const filter of ['today', 'all'] as const) {
      for (const row of computeStandings(records, 'players', filter, NOW)) {
        const s = playerReport(records, row.key, filter, NOW).summary;
        expect(s).toMatchObject({ games: row.games, wins: row.wins, losses: row.losses, pointsFor: row.pointsFor, pointsAgainst: row.pointsAgainst, diff: row.diff, score: row.score });
      }
    }
  });
});
