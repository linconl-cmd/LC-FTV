import type { Score, Team } from './types';

/** Placar calculado a partir da lista de pontos. */
export function getScore(points: readonly Team[]): Score {
  let A = 0;
  let B = 0;
  for (const p of points) {
    if (p === 'A') A++;
    else B++;
  }
  return { A, B };
}
