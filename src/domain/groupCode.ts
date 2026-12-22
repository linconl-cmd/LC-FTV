/** Alfabeto dos códigos (sem 0, O, 1, I, L), igual ao do servidor. */
export const CODE_ALPHABET = '23456789ABCDEFGHJKMNPQRSTUVWXYZ';
export const CODE_LENGTH = 8;

/** "abcd-efgh" -> "ABCDEFGH". */
export function normalizeGroupCode(raw: string): string {
  return raw.toUpperCase().replace(/[^A-Z0-9]/g, '');
}

export function isValidGroupCode(raw: string): boolean {
  const c = normalizeGroupCode(raw);
  return c.length === CODE_LENGTH && [...c].every((ch) => CODE_ALPHABET.includes(ch));
}

/** "ABCDEFGH" -> "ABCD-EFGH". */
export function formatGroupCode(raw: string): string {
  const c = normalizeGroupCode(raw);
  return c.length > 4 ? `${c.slice(0, 4)}-${c.slice(4)}` : c;
}
