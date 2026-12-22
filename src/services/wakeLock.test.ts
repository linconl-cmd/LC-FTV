import { describe, expect, it } from 'vitest';
import { createWakeLock, type WakeLockSentinelLike } from './wakeLock';

function fakeEnv() {
  let visible = true;
  let listener: (() => void) | null = null;
  let requests = 0;
  const sentinels: (WakeLockSentinelLike & { released: boolean; fire: () => void })[] = [];
  const env = {
    request: async () => {
      requests++;
      let cb: () => void = () => undefined;
      const s = {
        released: false,
        async release() {
          s.released = true;
          cb();
        },
        addEventListener(_t: 'release', c: () => void) {
          cb = c;
        },
        fire() {
          cb();
        },
      };
      sentinels.push(s);
      return s;
    },
    isVisible: () => visible,
    onVisibilityChange: (cb: () => void) => {
      listener = cb;
      return () => {
        listener = null;
      };
    },
  };
  return {
    env,
    sentinels,
    requests: () => requests,
    setVisible(v: boolean) {
      visible = v;
      listener?.();
    },
    hasListener: () => listener !== null,
  };
}

describe('tela acesa', () => {
  it('pede ao começar e solta ao parar', async () => {
    const f = fakeEnv();
    const wl = createWakeLock(f.env);
    await wl.start();
    expect(f.requests()).toBe(1);
    await wl.stop();
    expect(f.sentinels[0]?.released).toBe(true);
    expect(f.hasListener()).toBe(false);
  });

  it('pede de novo ao voltar para o app', async () => {
    const f = fakeEnv();
    const wl = createWakeLock(f.env);
    await wl.start();
    // o navegador solta o bloqueio quando o app vai para segundo plano
    f.sentinels[0]?.fire();
    f.setVisible(false);
    f.setVisible(true);
    await new Promise((r) => setTimeout(r, 0));
    expect(f.requests()).toBe(2);
  });

  it('não pede duas vezes se já está ativo', async () => {
    const f = fakeEnv();
    const wl = createWakeLock(f.env);
    await wl.start();
    await wl.start();
    f.setVisible(true);
    expect(f.requests()).toBe(1);
  });

  it('sem suporte, não quebra', async () => {
    const wl = createWakeLock({ isVisible: () => true, onVisibilityChange: () => () => undefined });
    await expect(wl.start()).resolves.toBeUndefined();
    await expect(wl.stop()).resolves.toBeUndefined();
  });

  it('se o pedido falhar, segue sem erro', async () => {
    const wl = createWakeLock({
      request: () => Promise.reject(new Error('negado')),
      isVisible: () => true,
      onVisibilityChange: () => () => undefined,
    });
    await expect(wl.start()).resolves.toBeUndefined();
  });

  it('não pede com a página escondida', async () => {
    const f = fakeEnv();
    f.setVisible(false);
    const wl = createWakeLock(f.env);
    await wl.start();
    expect(f.requests()).toBe(0);
  });
});
