import { describe, expect, it } from 'vitest';
import { sharePng, type ShareEnv } from './share';

const blob = new Blob(['x'], { type: 'image/png' });

function env(over: Partial<ShareEnv> = {}) {
  const calls = { shared: 0, downloaded: [] as string[] };
  const e: ShareEnv = {
    canShareFiles: () => true,
    share: async () => void calls.shared++,
    download: (f) => void calls.downloaded.push(f.name),
    ...over,
  };
  return { e, calls };
}

describe('compartilhar imagem', () => {
  it('usa a Web Share API quando há suporte', async () => {
    const { e, calls } = env();
    expect(await sharePng(blob, 'vitoria.png', 'LC-FTV', e)).toBe('shared');
    expect(calls.shared).toBe(1);
    expect(calls.downloaded).toEqual([]);
  });

  it('sem suporte, baixa o PNG', async () => {
    const { e, calls } = env({ canShareFiles: () => false });
    expect(await sharePng(blob, 'vitoria.png', 'LC-FTV', e)).toBe('downloaded');
    expect(calls.downloaded).toEqual(['vitoria.png']);
  });

  it('cancelar não baixa nada', async () => {
    const { e, calls } = env({ share: () => Promise.reject(new DOMException('x', 'AbortError')) });
    expect(await sharePng(blob, 'a.png', 't', e)).toBe('cancelled');
    expect(calls.downloaded).toEqual([]);
  });

  it('outro erro do compartilhamento cai para o download', async () => {
    const { e, calls } = env({ share: () => Promise.reject(new Error('falhou')) });
    expect(await sharePng(blob, 'a.png', 't', e)).toBe('downloaded');
    expect(calls.downloaded).toEqual(['a.png']);
  });
});
