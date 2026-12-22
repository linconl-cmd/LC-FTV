/** Tempo em que novos toques de ponto são ignorados após cada ponto. */
export const TAP_LOCK_MS = 600;

/**
 * Aceita o toque se ainda não houve ponto ou se já passou o tempo de trava.
 * `lastAccepted` é o instante (ms) do último ponto aceito.
 */
export function acceptTap(now: number, lastAccepted: number | null, lockMs = TAP_LOCK_MS): boolean {
  return lastAccepted === null || now - lastAccepted >= lockMs;
}
