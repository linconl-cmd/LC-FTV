import { DEFAULT_CONFIG, type Config, type RulesState, type Team } from './types';

/** 'AAB' -> ['A', 'A', 'B'] */
export function pts(s: string): Team[] {
  return [...s].map((c) => {
    if (c !== 'A' && c !== 'B') throw new Error(`ponto inválido: ${c}`);
    return c;
  });
}

/** Lista com `a` pontos de A e `b` de B, alternando para não terminar cedo. */
export function mix(a: number, b: number): Team[] {
  const out: Team[] = [];
  let ra = a;
  let rb = b;
  while (ra > 0 || rb > 0) {
    if (ra > 0) {
      out.push('A');
      ra--;
    }
    if (rb > 0) {
      out.push('B');
      rb--;
    }
  }
  return out;
}

export function state(
  points: Team[] = [],
  over: Partial<Omit<RulesState, 'config'>> & { config?: Partial<Config> } = {},
): RulesState {
  const { config, ...rest } = over;
  return {
    points,
    confirmedSwitches: [],
    firstServer: 'A',
    ...rest,
    config: { ...DEFAULT_CONFIG, ...config },
  };
}
