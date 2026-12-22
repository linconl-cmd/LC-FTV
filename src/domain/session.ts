import { cleanName, isValidName, normalizeConfig } from './names';
import { derive } from './match';
import { addPoint, undo } from './match';
import { confirmSwitch } from './sideSwitch';
import type { TeamNames } from './speech';
import type { Config, RulesState, Team } from './types';

/** Partida em andamento: regras + dados de exibição. */
export interface Match {
  id: string;
  names: TeamNames;
  colors: Record<Team, string>;
  rules: RulesState;
  /** Troca manual de posição na tela (botão "Inverter lados"). */
  manualSwap: boolean;
  startedAt: number;
  /** Instante em que o jogo foi vencido; null enquanto estiver em andamento. */
  endedAt: number | null;
}

export interface NewMatchInput {
  names: TeamNames;
  colors: Record<Team, string>;
  firstServer: Team;
  config: Config;
}

export function createMatch(input: NewMatchInput, id: string, now: number): Match {
  return {
    id,
    names: input.names,
    colors: input.colors,
    rules: { points: [], confirmedSwitches: [], firstServer: input.firstServer, config: input.config },
    manualSwap: false,
    startedAt: now,
    endedAt: null,
  };
}

export const scorePoint = (m: Match, team: Team, now: number = Date.now()): Match => {
  const rules = addPoint(m.rules, team);
  if (rules === m.rules) return m;
  return { ...m, rules, endedAt: derive(rules).finished ? now : null };
};

export const undoPoint = (m: Match): Match => {
  const rules = undo(m.rules);
  return rules === m.rules ? m : { ...m, rules, endedAt: null };
};

export const confirmFlip = (m: Match): Match => {
  const rules = confirmSwitch(m.rules);
  return rules === m.rules ? m : { ...m, rules };
};

export const toggleManualSwap = (m: Match): Match => ({ ...m, manualSwap: !m.manualSwap });

export const setSpeak = (m: Match, speak: boolean): Match => ({
  ...m,
  rules: { ...m.rules, config: { ...m.rules.config, speak } },
});

/** Troca os nomes; se algum for inválido, não muda nada. */
export function renameTeams(m: Match, names: TeamNames): Match {
  const all = [...names.A, ...names.B];
  if (!all.every(isValidName)) return m;
  const clean = (p: readonly [string, string]): [string, string] => [cleanName(p[0]), cleanName(p[1])];
  return { ...m, names: { A: clean(names.A), B: clean(names.B) } };
}

/** Dupla que aparece na esquerda (ou em cima, com o celular em pé). */
export function leftTeam(m: Match, flipped: boolean): Team {
  return m.manualSwap !== flipped ? 'B' : 'A';
}

const isTeam = (v: unknown): v is Team => v === 'A' || v === 'B';
const isStr = (v: unknown): v is string => typeof v === 'string';
const isPair = (v: unknown): v is [string, string] =>
  Array.isArray(v) && v.length === 2 && v.every(isStr);

/** Lê uma partida salva, descartando dados inválidos. Devolve null se não der para usar. */
export function sanitizeMatch(raw: unknown): Match | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const r = raw as Record<string, unknown>;
  const names = r.names as Record<string, unknown> | undefined;
  const colors = r.colors as Record<string, unknown> | undefined;
  const rules = r.rules as Record<string, unknown> | undefined;
  if (!isStr(r.id) || !names || !colors || !rules) return null;
  if (!isPair(names.A) || !isPair(names.B)) return null;
  if (!isStr(colors.A) || !isStr(colors.B)) return null;
  if (!Array.isArray(rules.points) || !isTeam(rules.firstServer)) return null;
  const points = rules.points.filter(isTeam);
  if (points.length !== rules.points.length) return null;
  const confirmed = Array.isArray(rules.confirmedSwitches)
    ? rules.confirmedSwitches.filter((n): n is number => Number.isInteger(n) && n > 0 && n <= points.length)
    : [];
  const startedAt = typeof r.startedAt === 'number' ? r.startedAt : Date.now();
  const config = normalizeConfig(rules.config as Partial<Config> | undefined);
  const m: Match = {
    id: r.id,
    names: { A: [cleanName(names.A[0]), cleanName(names.A[1])], B: [cleanName(names.B[0]), cleanName(names.B[1])] },
    colors: { A: colors.A, B: colors.B },
    rules: { points, confirmedSwitches: confirmed, firstServer: rules.firstServer, config },
    manualSwap: r.manualSwap === true,
    startedAt,
    endedAt: null,
  };
  if (derive(m.rules).finished) m.endedAt = typeof r.endedAt === 'number' ? r.endedAt : startedAt;
  return m;
}
