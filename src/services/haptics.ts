/** Vibra se o aparelho suportar; nunca lança erro. */
export function vibrate(pattern: number | number[]): void {
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate(pattern);
    }
  } catch {
    /* sem suporte: segue sem vibrar */
  }
}
