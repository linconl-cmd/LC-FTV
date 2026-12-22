import { registerSW } from 'virtual:pwa-register';

let updateSW: ((reloadPage?: boolean) => Promise<void>) | undefined;

/**
 * Registra o service worker. A nova versão fica esperando; `onWaiting` avisa a tela,
 * que decide quando instalar. Nada recarrega sozinho.
 */
export function initUpdater(onWaiting: () => void): void {
  try {
    updateSW = registerSW({
      onNeedRefresh: onWaiting,
      onRegisteredSW(_url, reg) {
        if (!reg) return;
        // procura versão nova de hora em hora, só com internet
        setInterval(() => {
          if (navigator.onLine) reg.update().catch(() => undefined);
        }, 60 * 60 * 1000);
      },
    });
  } catch {
    /* sem service worker: o app funciona do mesmo jeito */
  }
}

/** Instala a versão que está esperando e recarrega. Só chamar fora de partida. */
export function installUpdate(): void {
  void updateSW?.(true);
}
