import type { RulesState } from './types';
import { getWinner } from './winner';

/**
 * Total de pontos (soma das duas duplas) que dispara o alerta de virada
 * e ainda não foi confirmado, ou null.
 * Não há alerta no ponto que encerra o jogo nem quando o aviso está desligado.
 */
export function getPendingSwitch(
  state: Pick<RulesState, 'points' | 'confirmedSwitches' | 'config'>,
): number | null {
  const every = state.config.switchEvery;
  const total = state.points.length;
  if (every <= 0 || total === 0 || total % every !== 0) return null;
  if (state.confirmedSwitches.includes(total)) return null;
  if (getWinner(state.points, state.config) !== null) return null;
  return total;
}

/** Cada virada confirmada inverte as duplas na tela. */
export function isFlipped(confirmedSwitches: readonly number[]): boolean {
  return confirmedSwitches.length % 2 === 1;
}

/** "Já viramos": registra a virada pendente. Sem alerta pendente, nada muda. */
export function confirmSwitch(state: RulesState): RulesState {
  const pending = getPendingSwitch(state);
  if (pending === null) return state;
  return { ...state, confirmedSwitches: [...state.confirmedSwitches, pending] };
}
