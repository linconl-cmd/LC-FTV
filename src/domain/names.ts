import { DEFAULT_CONFIG, type Config } from './types';

export const MAX_NAME_LENGTH = 15;

/** Remove espaços extras (bordas e repetidos) e limita a 15 caracteres. */
export function cleanName(raw: string): string {
  const collapsed = raw.replace(/\s+/g, ' ').trim();
  return Array.from(collapsed).slice(0, MAX_NAME_LENGTH).join('').trim();
}

/** Chave para comparar nomes: "João" e "joao " são o mesmo nome. */
export function nameKey(raw: string): string {
  return cleanName(raw)
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase();
}

export function isValidName(raw: string): boolean {
  return cleanName(raw).length > 0;
}

/** Corrige valores inválidos de configuração (ex.: dados antigos ou digitados). */
export function normalizeConfig(input: Partial<Config> | null | undefined): Config {
  const c = input ?? {};
  const int = (v: unknown, min: number, max: number, fallback: number): number =>
    typeof v === 'number' && Number.isInteger(v) && v >= min && v <= max ? v : fallback;

  const pointsToWin = int(c.pointsToWin, 1, 99, DEFAULT_CONFIG.pointsToWin);
  const rawMax = c.maxPoints;
  const maxPoints =
    typeof rawMax === 'number' && Number.isInteger(rawMax) && rawMax > pointsToWin && rawMax <= 99
      ? rawMax
      : null;

  return {
    pointsToWin,
    winByTwo: typeof c.winByTwo === 'boolean' ? c.winByTwo : DEFAULT_CONFIG.winByTwo,
    maxPoints,
    switchEvery: int(c.switchEvery, 0, 99, DEFAULT_CONFIG.switchEvery),
    speak: typeof c.speak === 'boolean' ? c.speak : DEFAULT_CONFIG.speak,
  };
}

export const DEFAULT_COLORS = { A: '#0f7a3a', B: '#1750c8' } as const;

/** Cores iguais não são permitidas (compara sem diferenciar maiúsculas). */
export function colorsDiffer(a: string, b: string): boolean {
  return a.trim().toLowerCase() !== b.trim().toLowerCase();
}
