export interface UpdateContext {
  /** Há uma nova versão esperando para entrar. */
  updateWaiting: boolean;
  /** Há partida em andamento (inclusive no fim de jogo ainda não guardado). */
  matchActive: boolean;
  online: boolean;
}

/** A nova versão só pode ser instalada fora de uma partida e com internet. */
export function canInstallUpdate(c: UpdateContext): boolean {
  return c.updateWaiting && !c.matchActive && c.online;
}

/** Pedir confirmação ao sair da página só enquanto houver partida. */
export function shouldConfirmLeave(matchActive: boolean): boolean {
  return matchActive;
}
