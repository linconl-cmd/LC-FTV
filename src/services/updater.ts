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
        let last = Date.now();
        const check = () => {
          if (!navigator.onLine) return;
          last = Date.now();
          reg.update().catch(() => undefined);
        };
        // de hora em hora enquanto o app está ativo
        setInterval(check, 60 * 60 * 1000);
        // celular: o app fica "congelado" em segundo plano e o relógio não corre. Ao voltar para ele
        // (ou quando a internet volta) procura na hora, no máximo a cada 2 min.
        const soon = () => {
          if (document.visibilityState === 'visible' && Date.now() - last > 2 * 60 * 1000) check();
        };
        document.addEventListener('visibilitychange', soon);
        window.addEventListener('focus', soon);
        window.addEventListener('online', soon);
        soon();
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
