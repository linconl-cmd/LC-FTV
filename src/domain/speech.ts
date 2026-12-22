import { getScore } from './score';
import { getServer } from './serve';
import type { Team } from './types';

export type TeamNames = Record<Team, readonly [string, string]>;

export const SWITCH_SPEECH = 'Virar de lado';

export function teamLabel(names: readonly [string, string]): string {
  return `${names[0]} e ${names[1]}`;
}

/**
 * Texto do placar: primeiro os pontos de quem saca, inclusive no empate.
 * Ex.: "Ana e Bia, 5 a 3".
 */
export function scoreSpeech(
  names: TeamNames,
  points: readonly Team[],
  firstServer: Team,
): string {
  const server = getServer(points, firstServer);
  const receiver: Team = server === 'A' ? 'B' : 'A';
  const score = getScore(points);
  return `${teamLabel(names[server])}, ${score[server]} a ${score[receiver]}`;
}

/** Texto do fim de jogo. */
export function winSpeech(names: TeamNames, winner: Team, points: readonly Team[]): string {
  const loser: Team = winner === 'A' ? 'B' : 'A';
  const score = getScore(points);
  return `Fim de jogo. Vitória de ${teamLabel(names[winner])}, ${score[winner]} a ${score[loser]}`;
}
