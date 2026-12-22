import type { Config, Score, Team } from './types';

/** Vencedor para um placar, ou null se o jogo continua. */
export function winnerOfScore(score: Score, config: Config): Team | null {
  const hi: Team = score.A >= score.B ? 'A' : 'B';
  const high = score[hi];
  const low = hi === 'A' ? score.B : score.A;

  if (config.maxPoints !== null && high >= config.maxPoints) return hi;
  if (high < config.pointsToWin) return null;
  if (config.winByTwo && high - low < 2) return null;
  return hi;
}

/**
 * Fim do jogo a partir da lista de pontos. Percorre os pontos em ordem e para
 * no primeiro que encerra o jogo, então pontos "sobrando" depois do fim
 * (dado corrompido) não mudam o resultado.
 */
export function getResult(
  points: readonly Team[],
  config: Config,
): { winner: Team; endIndex: number } | null {
  const score: Score = { A: 0, B: 0 };
  for (let i = 0; i < points.length; i++) {
    score[points[i] as Team]++;
    const winner = winnerOfScore(score, config);
    if (winner !== null) return { winner, endIndex: i };
  }
  return null;
}

/** Vencedor a partir da lista de pontos, ou null se o jogo continua. */
export function getWinner(points: readonly Team[], config: Config): Team | null {
  return getResult(points, config)?.winner ?? null;
}
