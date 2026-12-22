/** Tira espaços e deixa em minúsculas: e-mails não diferenciam maiúsculas. */
export function normalizeEmail(raw: string): string {
  return raw.trim().toLowerCase();
}

/** Validação simples de formato (o servidor confere de verdade ao enviar). */
export function isValidEmail(raw: string): boolean {
  const e = normalizeEmail(raw);
  return e.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e);
}

/** Só os dígitos do código (aceita "123 456" ou "123-456"). */
export function normalizeOtp(raw: string): string {
  return raw.replace(/\D/g, '');
}

/** O código do e-mail tem de 6 a 8 dígitos, conforme a configuração do projeto. */
export function isValidOtp(raw: string): boolean {
  return /^\d{6,8}$/.test(normalizeOtp(raw));
}
