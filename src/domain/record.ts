import { getScore } from './score';
import type { Match } from './session';
import type { TeamNames } from './speech';
import { cleanName, normalizeConfig } from './names';
import type { Config, Score, Team } from './types';
import { getWinner } from './winner';

export type MatchStatus = 'finished' | 'abandoned';

/** Partida guardada. A lista de pontos continua sendo a fonte da verdade. */
export interface MatchRecord {
  /** UUID da partida (também usado para não duplicar no envio, na etapa 7). */
  id: string;
  status: MatchStatus;
  startedAt: number;
  endedAt: number;
  names: TeamNames;
  /** IDs dos jogadores, na mesma ordem dos nomes. */
  players: Record<Team, [string, string]>;
  colors: Record<Team, string>;
  firstServer: Team;
  config: Config;
  points: Team[];
  confirmedSwitches: number[];
  /** Grupo online em que a partida foi registrada (null/ausente = só neste aparelho). */
  groupId?: string | null;
  /** Quem registrou (ID do login anônimo); null/ausente = ainda não enviada. */
  createdBy?: string | null;
}

export function buildRecord(
  match: Match,
  status: MatchStatus,
  now: number,
  players: Record<Team, [string, string]>,
  meta: { groupId?: string | null; createdBy?: string | null } = {},
): MatchRecord {
  return {
    id: match.id,
    status,
    startedAt: match.startedAt,
    endedAt: status === 'finished' ? (match.endedAt ?? now) : now,
    names: match.names,
    players,
    colors: match.colors,
    firstServer: match.rules.firstServer,
    config: match.rules.config,
    points: [...match.rules.points],
    confirmedSwitches: [...match.rules.confirmedSwitches],
    groupId: meta.groupId ?? null,
    createdBy: meta.createdBy ?? null,
  };
}

export const recordScore = (r: MatchRecord): Score => getScore(r.points);

/** Só partidas terminadas têm vencedor. */
export const recordWinner = (r: MatchRecord): Team | null =>
  r.status === 'finished' ? getWinner(r.points, r.config) : null;

export const recordDuration = (r: MatchRecord): number => Math.max(0, r.endedAt - r.startedAt);

export const HISTORY_LIMIT = 50;

/** As partidas mais recentes primeiro, limitadas a 50. */
export function recentMatches(records: readonly MatchRecord[], limit = HISTORY_LIMIT): MatchRecord[] {
  return [...records].sort((a, b) => b.endedAt - a.endedAt).slice(0, limit);
}

const isTeam = (v: unknown): v is Team => v === 'A' || v === 'B';
const isStr = (v: unknown): v is string => typeof v === 'string' && v.length > 0;
const pair = (v: unknown): [string, string] | null =>
  Array.isArray(v) && v.length === 2 && isStr(v[0]) && isStr(v[1]) ? [v[0], v[1]] : null;

/**
 * Valida uma partida vinda de fora (servidor). Devolve null se faltar algo.
 * Não lê groupId nem createdBy: quem chama define esses dois.
 */
export function sanitizeRecord(raw: unknown): MatchRecord | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const r = raw as Record<string, unknown>;
  const names = r.names as Record<string, unknown> | undefined;
  const players = r.players as Record<string, unknown> | undefined;
  const colors = r.colors as Record<string, unknown> | undefined;
  if (!names || !players || !colors) return null;
  const nA = pair(names.A);
  const nB = pair(names.B);
  const pA = pair(players.A);
  const pB = pair(players.B);
  if (!nA || !nB || !pA || !pB) return null;
  if (!isStr(r.id) || (r.status !== 'finished' && r.status !== 'abandoned')) return null;
  if (typeof r.startedAt !== 'number' || typeof r.endedAt !== 'number') return null;
  if (!isStr(colors.A) || !isStr(colors.B) || !isTeam(r.firstServer)) return null;
  if (!Array.isArray(r.points) || !r.points.every(isTeam)) return null;
  const confirmed = Array.isArray(r.confirmedSwitches)
    ? r.confirmedSwitches.filter((n): n is number => Number.isInteger(n) && n > 0)
    : [];
  return {
    id: r.id,
    status: r.status,
    startedAt: r.startedAt,
    endedAt: r.endedAt,
    names: { A: [cleanName(nA[0]), cleanName(nA[1])], B: [cleanName(nB[0]), cleanName(nB[1])] },
    players: { A: pA, B: pB },
    colors: { A: colors.A, B: colors.B },
    firstServer: r.firstServer,
    config: normalizeConfig(r.config as Partial<Config> | undefined),
    points: r.points as Team[],
    confirmedSwitches: confirmed,
  };
}
