export type ShareResult = 'shared' | 'downloaded' | 'cancelled';

export interface ShareEnv {
  canShareFiles: (file: File) => boolean;
  share: (data: { files: File[]; title: string }) => Promise<void>;
  download: (file: File) => void;
}

/**
 * Compartilha a imagem pela Web Share API; sem suporte (ou se falhar),
 * baixa o PNG. Cancelar o compartilhamento não é erro.
 */
export async function sharePng(
  blob: Blob,
  filename: string,
  title: string,
  env: ShareEnv = browserEnv(),
): Promise<ShareResult> {
  const file = new File([blob], filename, { type: 'image/png' });
  if (env.canShareFiles(file)) {
    try {
      await env.share({ files: [file], title });
      return 'shared';
    } catch (e) {
      if (e instanceof DOMException && e.name === 'AbortError') return 'cancelled';
      /* qualquer outra falha: cai para o download */
    }
  }
  env.download(file);
  return 'downloaded';
}

function browserEnv(): ShareEnv {
  return {
    canShareFiles: (file) =>
      typeof navigator !== 'undefined' &&
      typeof navigator.share === 'function' &&
      typeof navigator.canShare === 'function' &&
      navigator.canShare({ files: [file] }),
    share: (data) => navigator.share(data),
    download: (file) => {
      const url = URL.createObjectURL(file);
      const a = document.createElement('a');
      a.href = url;
      a.download = file.name;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
    },
  };
}
