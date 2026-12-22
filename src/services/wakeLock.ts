/** Partes do navegador que o controlador usa (injetáveis para teste). */
export interface WakeLockSentinelLike {
  release(): Promise<void>;
  addEventListener(type: 'release', cb: () => void): void;
}
export interface WakeLockEnv {
  request?: () => Promise<WakeLockSentinelLike>;
  isVisible: () => boolean;
  onVisibilityChange: (cb: () => void) => () => void;
}

/**
 * Mantém a tela acesa enquanto estiver ativo e pede de novo ao voltar para o app
 * (o navegador solta o bloqueio quando a aba/app vai para segundo plano).
 * Sem suporte ou com erro, não faz nada e o app segue normal.
 */
export function createWakeLock(env: WakeLockEnv) {
  let wanted = false;
  let sentinel: WakeLockSentinelLike | null = null;
  let pending = false;
  let stopListening: (() => void) | null = null;

  async function acquire(): Promise<void> {
    if (!wanted || sentinel || pending || !env.request || !env.isVisible()) return;
    pending = true;
    try {
      const s = await env.request();
      if (!wanted) {
        await s.release().catch(() => undefined);
        return;
      }
      sentinel = s;
      s.addEventListener('release', () => {
        if (sentinel === s) sentinel = null;
      });
    } catch {
      /* negado ou sem suporte: segue sem tela acesa */
    } finally {
      pending = false;
    }
  }

  return {
    start(): Promise<void> {
      wanted = true;
      stopListening ??= env.onVisibilityChange(() => {
        if (env.isVisible()) void acquire();
      });
      return acquire();
    },
    async stop(): Promise<void> {
      wanted = false;
      stopListening?.();
      stopListening = null;
      const s = sentinel;
      sentinel = null;
      await s?.release().catch(() => undefined);
    },
  };
}

/** Controlador ligado ao navegador real. */
export function createBrowserWakeLock() {
  const nav = typeof navigator !== 'undefined' ? (navigator as Navigator & { wakeLock?: { request(t: 'screen'): Promise<WakeLockSentinelLike> } }) : undefined;
  return createWakeLock({
    request: nav?.wakeLock ? () => nav.wakeLock!.request('screen') : undefined,
    isVisible: () => typeof document === 'undefined' || document.visibilityState === 'visible',
    onVisibilityChange: (cb) => {
      document.addEventListener('visibilitychange', cb);
      return () => document.removeEventListener('visibilitychange', cb);
    },
  });
}
