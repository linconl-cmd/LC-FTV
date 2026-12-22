import { inFilter, type DateFilter } from './dateFilters';
import { getScore } from './score';
import { recordWinner, type MatchRecord } from './record';
import type { Team } from './types';

export type StandingsKind = 'pairs' | 'players';

export const WIN_POINTS = 3;
export const SHARE_TOP = 10;

export interface Row {
  /** Dupla: IDs ordenados; jogador: o ID. */
  key: string;
  name: string;
  position: number;
  games: number;
  wins: number;
  losses: number;
  pointsFor: number;
  pointsAgainst: number;
  /** Saldo de pontos (feitos menos sofridos). */
  diff: number;
  /** Pontuação: vitória = 3, derrota = 0. */
  score: number;
}

type Entity = { key: string; name: string };

/** Quem participa de cada lado, conforme o tipo de tabela. */
function entities(r: MatchRecord, team: Team, kind: StandingsKind): Entity[] {
  const ids = r.players[team];
  const names = r.names[team];
  if (kind === 'players') {
    const seen = new Set<string>();
    const out: Entity[] = [];
    ids.forEach((id, i) => {
      if (seen.has(id)) return;
      seen.add(id);
      out.push({ key: id, name: names[i] as string });
    });
    return out;
  }
  // Ana/Bia e Bia/Ana são a mesma dupla: chave com IDs ordenados, nome em ordem alfabética.
  const key = [...ids].sort().join('|');
  const name = [...names].sort((a, b) => a.localeCompare(b, 'pt-BR')).join(' e ');
  return [{ key, name }];
}

/**
 * Tabela calculada das partidas (nada é guardado pronto).
 * Só entram partidas terminadas, com vencedor, dentro do filtro de data.
 * Desempate: saldo de pontos, depois pontos feitos, depois nome.
 */
export function computeStandings(
  records: readonly MatchRecord[],
  kind: StandingsKind,
  filter: DateFilter,
  now: number,
): Row[] {
  const used = records
    .filter((r) => r.status === 'finished' && recordWinner(r) !== null && inFilter(r.endedAt, filter, now))
    .sort((a, b) => a.endedAt - b.endedAt); // o nome mais recente vence

  const rows = new Map<string, Omit<Row, 'position'>>();

  for (const r of used) {
    const winner = recordWinner(r) as Team;
    const score = getScore(r.points);
    for (const team of ['A', 'B'] as Team[]) {
      const other: Team = team === 'A' ? 'B' : 'A';
      for (const e of entities(r, team, kind)) {
        const row = rows.get(e.key) ?? {
          key: e.key,
          name: e.name,
          games: 0,
          wins: 0,
          losses: 0,
          pointsFor: 0,
          pointsAgainst: 0,
          diff: 0,
          score: 0,
        };
        row.name = e.name;
        row.games++;
        if (team === winner) {
          row.wins++;
          row.score += WIN_POINTS;
        } else {
          row.losses++;
        }
        row.pointsFor += score[team];
        row.pointsAgainst += score[other];
        row.diff = row.pointsFor - row.pointsAgainst;
        rows.set(e.key, row);
      }
    }
  }

  const sorted = [...rows.values()].sort(
    (a, b) =>
      b.score - a.score ||
      b.diff - a.diff ||
      b.pointsFor - a.pointsFor ||
      a.name.localeCompare(b.name, 'pt-BR'),
  );

  // Empate em tudo divide a posição (1, 1, 3...).
  const out: Row[] = [];
  sorted.forEach((row, i) => {
    const prev = out[i - 1];
    const tied = prev && prev.score === row.score && prev.diff === row.diff && prev.pointsFor === row.pointsFor;
    out.push({ ...row, position: tied ? prev.position : i + 1 });
  });
  return out;
}

export const topRows = (rows: readonly Row[], n = SHARE_TOP): Row[] => rows.slice(0, n);
