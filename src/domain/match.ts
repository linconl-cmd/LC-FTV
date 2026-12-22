import { getPendingSwitch, isFlipped } from './sideSwitch';
import { getScore } from './score';
import { getServer } from './serve';
import type { RulesState, Score, Team } from './types';
import { getWinner } from './winner';

export interface Derived {
  score: Score;
  server: Team;
  winner: Team | null;
  finished: boolean;
  /** Total de pontos da virada pendente, ou null. */
  pendingSwitch: number | null;
  /** Duplas invertidas na tela pelas viradas confirmadas. */
  flipped: boolean;
}

/** Tudo o que a tela precisa, calculado da lista de pontos. */
export function derive(state: RulesState): Derived {
  const winner = getWinner(state.points, state.config);
  return {
    score: getScore(state.points),
    server: getServer(state.points, state.firstServer),
    winner,
    finished: winner !== null,
    pendingSwitch: getPendingSwitch(state),
    flipped: isFlipped(state.confirmedSwitches),
  };
}

/**
 * Soma 1 ponto. Não aceita ponto depois do fim do jogo nem com o alerta
 * de virada pendente (devolve o mesmo estado).
 */
export function addPoint(state: RulesState, team: Team): RulesState {
  const d = derive(state);
  if (d.finished || d.pendingSwitch !== null) return state;
  return { ...state, points: [...state.points, team] };
}

/**
 * Desfazer = remover o último ponto. Viradas confirmadas num total maior
 * que o novo número de pontos também são desfeitas.
 * No 0 x 0 não há o que desfazer.
 */
export function undo(state: RulesState): RulesState {
  if (state.points.length === 0) return state;
  const points = state.points.slice(0, -1);
  const confirmedSwitches = state.confirmedSwitches.filter((t) => t <= points.length);
  return { ...state, points, confirmedSwitches };
}
