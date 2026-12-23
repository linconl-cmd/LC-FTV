/** Tira espaços e deixa em minúsculas: e-mails não diferenciam maiúsculas. */
export function normalizeEmail(raw: string): string {
  return raw.trim().toLowerCase();
}

/** Validação simples de formato (o servidor confere de verdade ao enviar). */
export function isValidEmail(raw: string): boolean {
  const e = normalizeEmail(raw);
  return e.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e);
}
