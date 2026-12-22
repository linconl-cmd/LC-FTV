import { cleanName, nameKey } from './names';
import type { TeamNames } from './speech';
import type { Team } from './types';

export interface Player {
  id: string;
  /** Nome para exibir (como foi cadastrado da primeira vez). */
  name: string;
  /** Chave sem acento e caixa: "João" e "joao" têm a mesma chave. */
  nameKey: string;
  createdAt: number;
  lastUsedAt: number;
  /** Grupo em que este jogador já foi confirmado no servidor (ID oficial). */
  groupId?: string | null;
}

export function findPlayer(players: readonly Player[], raw: string): Player | undefined {
  const key = nameKey(raw);
  return players.find((p) => p.nameKey === key);
}

/** Se o jogador já existe, usa o nome cadastrado ("joao" vira "João"). */
export function canonicalName(players: readonly Player[], raw: string): string {
  return findPlayer(players, raw)?.name ?? cleanName(raw);
}

export function canonicalNames(players: readonly Player[], names: TeamNames): TeamNames {
  const c = (p: readonly [string, string]): [string, string] => [
    canonicalName(players, p[0]),
    canonicalName(players, p[1]),
  ];
  return { A: c(names.A), B: c(names.B) };
}

export interface Resolved {
  ids: Record<Team, [string, string]>;
  /** Jogadores novos ou com "último uso" atualizado, para gravar. */
  changed: Player[];
}

/** Acha (ou cria) o jogador de cada nome. Mesmo nome = mesmo ID. */
export function resolvePlayers(
  players: readonly Player[],
  names: TeamNames,
  newId: () => string,
  now: number,
): Resolved {
  const byKey = new Map(players.map((p) => [p.nameKey, p]));
  const changed = new Map<string, Player>();

  const get = (raw: string): string => {
    const name = cleanName(raw);
    const key = nameKey(name);
    const existing = byKey.get(key);
    const p: Player = existing
      ? { ...existing, lastUsedAt: now }
      : { id: newId(), name, nameKey: key, createdAt: now, lastUsedAt: now };
    byKey.set(key, p);
    changed.set(p.id, p);
    return p.id;
  };

  const ids: Resolved['ids'] = {
    A: [get(names.A[0]), get(names.A[1])],
    B: [get(names.B[0]), get(names.B[1])],
  };
  return { ids, changed: [...changed.values()] };
}

/** Nomes para sugerir, dos usados mais recentemente para os mais antigos. */
export function suggestionNames(players: readonly Player[]): string[] {
  return [...players].sort((a, b) => b.lastUsedAt - a.lastUsedAt).map((p) => p.name);
}
