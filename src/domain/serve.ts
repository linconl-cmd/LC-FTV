import type { Team } from './types';

/**
 * Quem saca: quem fez o último ponto (continua sacando se já sacava).
 * Antes do primeiro ponto, saca a dupla escolhida na Tela 1.
 */
export function getServer(points: readonly Team[], firstServer: Team): Team {
  return points.length > 0 ? (points[points.length - 1] as Team) : firstServer;
}
