/** Dupla: 'A' ou 'B'. */
export type Team = 'A' | 'B';

export interface Config {
  /** Pontos para vencer. */
  pointsToWin: number;
  /** Exige 2 pontos de diferença. */
  winByTwo: boolean;
  /** Limite máximo de pontos; null = sem limite. */
  maxPoints: number | null;
  /** Aviso de troca de lado a cada X pontos somados; 0 desliga. */
  switchEvery: number;
  /** Falar o placar em voz alta. */
  speak: boolean;
}

export const DEFAULT_CONFIG: Config = {
  pointsToWin: 18,
  winByTwo: true,
  maxPoints: null,
  switchEvery: 6,
  speak: true,
};

/**
 * Estado mínimo das regras. A lista de pontos é a fonte da verdade:
 * tudo o mais (placar, saque, vencedor, alerta) é calculado a partir dela.
 */
export interface RulesState {
  /** Quem fez cada ponto, em ordem. Ex.: ['A', 'A', 'B']. */
  points: readonly Team[];
  /** Totais de pontos (soma das duas duplas) em que a virada foi confirmada. */
  confirmedSwitches: readonly number[];
  /** Quem saca antes do primeiro ponto. */
  firstServer: Team;
  config: Config;
}

export interface Score {
  A: number;
  B: number;
}

export function otherTeam(team: Team): Team {
  return team === 'A' ? 'B' : 'A';
}
