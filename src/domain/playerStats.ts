import { inFilter, type DateFilter } from './dateFilters';
import { getScore } from './score';
import { recordWinner, type MatchRecord } from './record';
import { WIN_POINTS } from './standings';
import type { Team } from './types';

/** Uma partida terminada, vista pelo jogador. */
export interface PlayerGame {
  id: string;
  endedAt: number;
  /** Quem jogou junto (null se o mesmo jogador ocupa as duas vagas). */
  partner: { id: string; name: string } | null;
  /** Nomes da dupla adversária. */
  opponents: string;
  /** Pontos da dupla do jogador e da dupla adversária no placar final. */
  pointsFor: number;
  pointsAgainst: number;
  won: boolean;
}

export interface PartnerRow {
  key: string;
  name: string;
  games: number;
  wins: number;
  losses: number;
}

export interface PlayerSummary {
  games: number;
  wins: number;
  losses: number;
  pointsFor: number;
  pointsAgainst: number;
  /** Saldo de pontos (feitos menos sofridos). */
  diff: number;
  /** Pontuação: vitória = WIN_POINTS, derrota = 0 (a mesma regra da classificação). */
  score: number;
}

export interface PlayerReport {
  summary: PlayerSummary;
  /** Mais recente primeiro. */
  games: PlayerGame[];
  /** Com quem jogou: mais jogos primeiro, depois nome. */
  partners: PartnerRow[];
}

/**
 * Desempenho de um jogador, calculado das partidas (nada é guardado pronto).
 * Só entram partidas terminadas, com vencedor, dentro do período, como na classificação:
 * os pontos de cada partida valem para os dois da dupla e a vitória soma para os dois.
 */
export function playerReport(
  records: readonly MatchRecord[],
  playerId: string,
  filter: DateFilter,
  now: number,
): PlayerReport {
  const games: PlayerGame[] = [];

  for (const r of records) {
    if (r.status !== 'finished' || !inFilter(r.endedAt, filter, now)) continue;
    const winner = recordWinner(r);
    if (winner === null) continue;
    const team = (['A', 'B'] as Team[]).find((t) => r.players[t].includes(playerId));
    if (!team) continue;
    const other: Team = team === 'A' ? 'B' : 'A';

    const mine = r.players[team];
    const partnerIdx = mine[0] === playerId ? 1 : 0;
    const partnerId = mine[partnerIdx] as string;
    const score = getScore(r.points);

    games.push({
      id: r.id,
      endedAt: r.endedAt,
      partner: partnerId === playerId ? null : { id: partnerId, name: r.names[team][partnerIdx] as string },
      opponents: [...r.names[other]].sort((a, b) => a.localeCompare(b, 'pt-BR')).join(' e '),
      pointsFor: score[team],
      pointsAgainst: score[other],
      won: team === winner,
    });
  }

  games.sort((a, b) => b.endedAt - a.endedAt);

  const wins = games.filter((g) => g.won).length;
  const pointsFor = games.reduce((s, g) => s + g.pointsFor, 0);
  const pointsAgainst = games.reduce((s, g) => s + g.pointsAgainst, 0);

  const byPartner = new Map<string, PartnerRow>();
  // o nome mais recente vence (os jogos já estão do mais novo para o mais antigo)
  for (const g of [...games].reverse()) {
    if (!g.partner) continue;
    const row = byPartner.get(g.partner.id) ?? { key: g.partner.id, name: g.partner.name, games: 0, wins: 0, losses: 0 };
    row.name = g.partner.name;
    row.games++;
    if (g.won) row.wins++;
    else row.losses++;
    byPartner.set(g.partner.id, row);
  }
  const partners = [...byPartner.values()].sort((a, b) => b.games - a.games || a.name.localeCompare(b.name, 'pt-BR'));

  return {
    summary: {
      games: games.length,
      wins,
      losses: games.length - wins,
      pointsFor,
      pointsAgainst,
      diff: pointsFor - pointsAgainst,
      score: wins * WIN_POINTS,
    },
    games,
    partners,
  };
}
