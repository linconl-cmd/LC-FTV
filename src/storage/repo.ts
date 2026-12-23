import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import type { Remembered } from '../screens/NewMatch';
import { normalizeConfig } from '../domain/names';
import type { Player } from '../domain/players';
import type { MatchRecord } from '../domain/record';
import { sanitizeMatch, type Match } from '../domain/session';
import { remapRecord } from '../domain/sync';
import type { Team } from '../domain/types';
import type { GroupInfo, OutboxOp } from '../sync/types';
import type { LocalAccount } from '../domain/auth';

interface Schema extends DBSchema {
  matches: { key: string; value: MatchRecord; indexes: { 'by-ended': number } };
  players: { key: string; value: Player; indexes: { 'by-key': string } };
  /** Valores avulsos: partida em andamento, configurações, grupo e usuário. */
  kv: { key: string; value: unknown };
  /** Fila de envio ao servidor. */
  outbox: { key: string; value: OutboxOp };
}

const ACTIVE = 'activeMatch';
const REMEMBERED = 'remembered';
const GROUP = 'group';
const USER = 'userId';
const ACCOUNT = 'account';
const LAST_SYNC = 'lastSync';
const PULL_STATE = 'pullState';

/** Até onde já baixamos do grupo: a próxima consulta pede só o que mudou depois disso. */
export interface PullState {
  groupId: string;
  /** Maior carimbo de tempo do servidor já visto (ms). */
  cursor: number;
  /** Quando foi a última consulta completa (confere também as exclusões). */
  fullAt: number;
}

export function createRepo(dbName = 'lc-ftv') {
  let dbPromise: Promise<IDBPDatabase<Schema>> | null = null;
  const db = () =>
    (dbPromise ??= openDB<Schema>(dbName, 2, {
      upgrade(d, oldVersion) {
        if (oldVersion < 1) {
          d.createObjectStore('matches', { keyPath: 'id' }).createIndex('by-ended', 'endedAt');
          d.createObjectStore('players', { keyPath: 'id' }).createIndex('by-key', 'nameKey');
          d.createObjectStore('kv');
        }
        if (oldVersion < 2) d.createObjectStore('outbox', { keyPath: 'key' });
      },
    }));

  // Gravações da partida em andamento acontecem em fila, na ordem dos pontos.
  let queue: Promise<unknown> = Promise.resolve();
  const enqueue = <T>(fn: () => Promise<T>): Promise<T> => {
    const run = queue.then(fn, fn);
    queue = run.catch(() => undefined);
    return run;
  };

  const op = (type: OutboxOp['type'], matchId: string): OutboxOp => ({
    key: `${type === 'upsert' ? 'm' : 'd'}:${matchId}`,
    type,
    matchId,
    queuedAt: Date.now(),
    attempts: 0,
    lastError: null,
  });

  return {
    // ---------- partida em andamento ----------
    async loadActive(): Promise<Match | null> {
      return sanitizeMatch(await (await db()).get('kv', ACTIVE));
    },
    saveActive: (m: Match) => enqueue(async () => void (await (await db()).put('kv', m, ACTIVE))),
    clearActive: () => enqueue(async () => void (await (await db()).delete('kv', ACTIVE))),

    // ---------- configurações lembradas ----------
    async loadRemembered(): Promise<Remembered | null> {
      const raw = (await (await db()).get('kv', REMEMBERED)) as Partial<Remembered> | undefined;
      if (!raw || typeof raw !== 'object') return null;
      const col = raw.colors as Partial<Record<Team, unknown>> | undefined;
      const ok = (v: unknown): v is string => typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v);
      return {
        config: normalizeConfig(raw.config),
        colors: col && ok(col.A) && ok(col.B) ? { A: col.A, B: col.B } : { A: '#0f7a3a', B: '#1750c8' },
      };
    },
    saveRemembered: (r: Remembered) => enqueue(async () => void (await (await db()).put('kv', r, REMEMBERED))),

    // ---------- jogadores ----------
    async listPlayers(): Promise<Player[]> {
      return (await db()).getAll('players');
    },
    async putPlayers(players: Player[]): Promise<void> {
      const tx = (await db()).transaction('players', 'readwrite');
      await Promise.all([...players.map((p) => tx.store.put(p)), tx.done]);
    },
    /**
     * O servidor confirmou o jogador com este ID oficial. Se o ID mudou, troca o ID
     * no jogador e em todas as partidas locais, na mesma transação.
     */
    async adoptPlayerId(oldId: string, newId: string, groupId: string): Promise<void> {
      const tx = (await db()).transaction(['players', 'matches'], 'readwrite');
      const players = tx.objectStore('players');
      const matches = tx.objectStore('matches');
      const p = await players.get(oldId);
      if (p) {
        if (oldId !== newId) await players.delete(oldId);
        await players.put({ ...p, id: newId, groupId });
      }
      if (oldId !== newId) {
        const map = new Map([[oldId, newId]]);
        for (const r of await matches.getAll()) {
          const next = remapRecord(r, map);
          if (next !== r) await matches.put(next);
        }
      }
      await tx.done;
    },

    // ---------- partidas ----------
    /**
     * Grava a partida e os jogadores na mesma transação. Mesmo ID = substitui, não duplica.
     * Se a partida é de um grupo, coloca o envio na fila na mesma transação.
     */
    async saveMatch(record: MatchRecord, players: Player[]): Promise<void> {
      const tx = (await db()).transaction(['matches', 'players', 'outbox'], 'readwrite');
      const ops: Promise<unknown>[] = [tx.objectStore('matches').put(record), tx.done];
      for (const p of players) ops.push(tx.objectStore('players').put(p));
      if (record.groupId) {
        ops.push(tx.objectStore('outbox').delete(`d:${record.id}`));
        ops.push(tx.objectStore('outbox').put(op('upsert', record.id)));
      }
      await Promise.all(ops);
    },

    async getMatch(id: string): Promise<MatchRecord | undefined> {
      return (await db()).get('matches', id);
    },

    async listMatches(): Promise<MatchRecord[]> {
      return (await (await db()).getAllFromIndex('matches', 'by-ended')).reverse();
    },

    /** Exclui a partida deste aparelho; se era do grupo, enfileira a exclusão no servidor. */
    async deleteMatch(id: string): Promise<void> {
      const tx = (await db()).transaction(['matches', 'outbox'], 'readwrite');
      const existing = await tx.objectStore('matches').get(id);
      await tx.objectStore('matches').delete(id);
      await tx.objectStore('outbox').delete(`m:${id}`);
      if (existing?.groupId) await tx.objectStore('outbox').put(op('delete', id));
      await tx.done;
    },

    /** Grava partidas vindas do servidor (sem enfileirar nada). */
    async putMatches(records: MatchRecord[]): Promise<void> {
      const tx = (await db()).transaction('matches', 'readwrite');
      await Promise.all([...records.map((r) => tx.store.put(r)), tx.done]);
    },

    async deleteLocalMatches(ids: string[]): Promise<void> {
      const tx = (await db()).transaction('matches', 'readwrite');
      await Promise.all([...ids.map((id) => tx.store.delete(id)), tx.done]);
    },

    // ---------- grupo ----------
    async getGroup(): Promise<GroupInfo | null> {
      const g = (await (await db()).get('kv', GROUP)) as Partial<GroupInfo> | undefined;
      return g && typeof g.id === 'string' && typeof g.code === 'string'
        ? { id: g.id, code: g.code, name: typeof g.name === 'string' ? g.name : '' }
        : null;
    },
    async setGroup(g: GroupInfo): Promise<void> {
      await (await db()).put('kv', g, GROUP);
    },
    /** Sai do grupo: apaga a fila e solta as partidas e jogadores (os dados continuam no aparelho). */
    async leaveGroup(): Promise<void> {
      const tx = (await db()).transaction(['kv', 'outbox', 'matches', 'players'], 'readwrite');
      await tx.objectStore('kv').delete(GROUP);
      await tx.objectStore('kv').delete(LAST_SYNC);
      await tx.objectStore('kv').delete(PULL_STATE);
      await tx.objectStore('outbox').clear();
      for (const r of await tx.objectStore('matches').getAll()) {
        await tx.objectStore('matches').put({ ...r, groupId: null, createdBy: null });
      }
      for (const p of await tx.objectStore('players').getAll()) {
        await tx.objectStore('players').put({ ...p, groupId: null });
      }
      await tx.done;
    },
    /**
     * Ao entrar num grupo: coloca na fila as partidas que só existem neste aparelho.
     * Devolve quantas foram.
     */
    async queueLocalMatches(groupId: string): Promise<number> {
      const tx = (await db()).transaction(['matches', 'outbox'], 'readwrite');
      let n = 0;
      for (const r of await tx.objectStore('matches').getAll()) {
        if (r.groupId) continue;
        await tx.objectStore('matches').put({ ...r, groupId });
        await tx.objectStore('outbox').put(op('upsert', r.id));
        n++;
      }
      await tx.done;
      return n;
    },

    async getUserId(): Promise<string | null> {
      const v = await (await db()).get('kv', USER);
      return typeof v === 'string' ? v : null;
    },
    async setUserId(id: string): Promise<void> {
      await (await db()).put('kv', id, USER);
    },
    // ---------- conta (login guardado no aparelho) ----------
    async getAccount(): Promise<LocalAccount | null> {
      const v = (await (await db()).get('kv', ACCOUNT)) as Partial<LocalAccount> | undefined;
      return v && typeof v.userId === 'string' && typeof v.email === 'string' ? { userId: v.userId, email: v.email } : null;
    },
    async setAccount(a: LocalAccount): Promise<void> {
      const tx = (await db()).transaction('kv', 'readwrite');
      await tx.store.put(a, ACCOUNT);
      await tx.store.put(a.userId, USER);
      await tx.done;
    },
    async clearAccount(): Promise<void> {
      const tx = (await db()).transaction('kv', 'readwrite');
      await tx.store.delete(ACCOUNT);
      await tx.store.delete(USER);
      await tx.done;
    },
    async getLastSync(): Promise<number | null> {
      const v = await (await db()).get('kv', LAST_SYNC);
      return typeof v === 'number' ? v : null;
    },
    async setLastSync(ts: number): Promise<void> {
      await (await db()).put('kv', ts, LAST_SYNC);
    },
    /** Marca da última consulta ao servidor (só para o grupo atual). */
    async getPullState(groupId: string): Promise<PullState | null> {
      const v = (await (await db()).get('kv', PULL_STATE)) as Partial<PullState> | undefined;
      return v && v.groupId === groupId && typeof v.cursor === 'number' && typeof v.fullAt === 'number'
        ? { groupId, cursor: v.cursor, fullAt: v.fullAt }
        : null;
    },
    async setPullState(s: PullState): Promise<void> {
      await (await db()).put('kv', s, PULL_STATE);
    },

    // ---------- fila de envio ----------
    async listOutbox(): Promise<OutboxOp[]> {
      return (await (await db()).getAll('outbox')).sort((a, b) => a.queuedAt - b.queuedAt);
    },
    async countOutbox(): Promise<number> {
      return (await db()).count('outbox');
    },
    async removeOp(key: string): Promise<void> {
      await (await db()).delete('outbox', key);
    },
    async failOp(key: string, message: string): Promise<void> {
      const d = await db();
      const cur = await d.get('outbox', key);
      if (cur) await d.put('outbox', { ...cur, attempts: cur.attempts + 1, lastError: message });
    },
  };
}

export type Repo = ReturnType<typeof createRepo>;
