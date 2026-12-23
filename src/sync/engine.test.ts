import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { DEFAULT_COLORS } from '../domain/names';
import { buildRecord, type MatchRecord } from '../domain/record';
import { resolvePlayers } from '../domain/players';
import { createMatch, scorePoint } from '../domain/session';
import { DEFAULT_CONFIG } from '../domain/types';
import { createRepo, type Repo } from '../storage/repo';
import { runSync } from './engine';
import { AuthRequiredError, type GroupInfo, type Remote, type RemotePlayer } from './types';

/** Servidor simulado: guarda tudo em memória, com as mesmas regras do SQL. */
function fakeServer() {
  const state = {
    players: new Map<string, RemotePlayer & { key: string }>(),
    matches: new Map<string, { record: MatchRecord; createdBy: string }>(),
    upserts: 0,
    offline: false,
    failNext: 0,
    rejectUpsert: false,
    /** Relógio do servidor (ms): cada gravação avança 60 s, bem mais que a folga de 10 s da consulta. */
    clock: 1_000_000,
    updated: new Map<string, number>(),
    deletions: new Map<string, number>(),
    fullPulls: 0,
    deltaPulls: 0,
    deltaError: false,
  };
  const guard = () => {
    if (state.offline) throw new TypeError('Failed to fetch');
    if (state.failNext > 0) {
      state.failNext--;
      throw new TypeError('Failed to fetch');
    }
  };
  const group: GroupInfo = { id: 'g1', code: 'ABCDEFGH', name: 'Racha' };
  const remoteFor = (userId: string, incremental = false): Remote => ({
    async ensureSession() {
      guard();
      return userId;
    },
    async createGroup() {
      guard();
      return group;
    },
    async joinGroup() {
      guard();
      return group;
    },
    async ensurePlayer(_g, p) {
      guard();
      const existing = state.players.get(p.nameKey);
      if (existing) return existing.id;
      state.clock += 60_000;
      state.players.set(p.nameKey, { id: p.id, name: p.name, nameKey: p.nameKey, createdAt: state.clock, key: p.nameKey });
      return p.id;
    },
    async upsertMatch(_g, record) {
      guard();
      if (state.rejectUpsert) throw new Error('new row violates row-level security policy');
      state.upserts++;
      state.clock += 60_000;
      state.updated.set(record.id, state.clock);
      const cur = state.matches.get(record.id);
      state.matches.set(record.id, { record: { ...record, groupId: undefined, createdBy: undefined }, createdBy: cur?.createdBy ?? userId });
    },
    async deleteMatch(id) {
      guard();
      const cur = state.matches.get(id);
      if (cur && cur.createdBy === userId) {
        state.matches.delete(id); // RLS: só quem registrou
        state.clock += 60_000;
        state.deletions.set(id, state.clock); // o gatilho do banco registra a exclusão
      }
    },
    async pull() {
      guard();
      state.fullPulls++;
      const stamps = [...state.players.values()].map((p) => p.createdAt).concat([...state.updated.values()]);
      return {
        players: [...state.players.values()].map(({ key: _k, ...p }) => p),
        matches: [...state.matches.entries()].map(([id, v]) => ({ ...v.record, id, createdBy: v.createdBy })),
        ...(incremental ? { cursor: stamps.length ? Math.max(...stamps) : null } : {}),
      };
    },
    ...(incremental
      ? {
          async pullSince(_g: string, since: number) {
            guard();
            if (state.deltaError) throw new Error('column matches.updated_at does not exist');
            state.deltaPulls++;
            const players = [...state.players.values()].filter((p) => p.createdAt > since).map(({ key: _k, ...p }) => p);
            const matches = [...state.matches.entries()]
              .filter(([id]) => (state.updated.get(id) ?? 0) > since)
              .map(([id, v]) => ({ ...v.record, id, createdBy: v.createdBy }));
            const deletedIds = [...state.deletions.entries()].filter(([, t]) => t > since).map(([id]) => id);
            const stamps = [...players.map((p) => p.createdAt), ...matches.map((m) => state.updated.get(m.id) ?? 0), ...state.deletions.values()].filter((t) => t > since);
            return { players, matches, deletedIds, cursor: stamps.length ? Math.max(...stamps) : null };
          },
        }
      : {}),
  });
  return { state, group, remoteFor };
}

let n = 0;
const newRepo = () => createRepo(`sync-${++n}`);

let idn = 0;
async function addMatch(repo: Repo, id: string, names: [string, string, string, string], groupId: string | null, userId: string | null = null) {
  let m = createMatch(
    { names: { A: [names[0], names[1]], B: [names[2], names[3]] }, colors: DEFAULT_COLORS, firstServer: 'A', config: DEFAULT_CONFIG },
    id,
    1000,
  );
  m = scorePoint(m, 'A', 2000);
  const known = await repo.listPlayers();
  const { ids, changed } = resolvePlayers(known, m.names, () => `local-${++idn}`, 5);
  await repo.saveMatch(buildRecord(m, 'abandoned', 3000, ids, { groupId, createdBy: userId }), changed);
}

async function joined(repo: Repo, server: ReturnType<typeof fakeServer>) {
  await repo.setGroup(server.group);
}

describe('sincronização', () => {
  it('sem grupo não faz nada', async () => {
    const r = await runSync(newRepo(), fakeServer().remoteFor('u1'));
    expect(r.skipped).toBe('no-group');
  });

  it('salva primeiro no aparelho, enfileira e envia ao sincronizar', async () => {
    const repo = newRepo();
    const s = fakeServer();
    await joined(repo, s);
    await addMatch(repo, 'm1', ['Ana', 'Bia', 'Caio', 'Davi'], s.group.id);
    expect(await repo.countOutbox()).toBe(1);
    expect(s.state.matches.size).toBe(0);

    const r = await runSync(repo, s.remoteFor('u1'));
    expect(r).toMatchObject({ ok: true, sent: 1 });
    expect(s.state.matches.get('m1')?.createdBy).toBe('u1');
    expect(await repo.countOutbox()).toBe(0);
    expect(await repo.getUserId()).toBe('u1');
    expect(await repo.getLastSync()).not.toBeNull();
  });

  it('reenviar não duplica a partida', async () => {
    const repo = newRepo();
    const s = fakeServer();
    await joined(repo, s);
    await addMatch(repo, 'm1', ['Ana', 'Bia', 'Caio', 'Davi'], s.group.id);
    await runSync(repo, s.remoteFor('u1'));
    // força o reenvio da mesma partida (por exemplo, a resposta se perdeu)
    await repo.saveMatch((await repo.getMatch('m1')) as MatchRecord, []);
    await runSync(repo, s.remoteFor('u1'));
    await repo.saveMatch((await repo.getMatch('m1')) as MatchRecord, []);
    await runSync(repo, s.remoteFor('u1'));
    expect(s.state.upserts).toBe(3);
    expect(s.state.matches.size).toBe(1);
    expect((await repo.listMatches()).length).toBe(1);
  });

  it('sem internet a fila fica intacta e o envio recomeça depois', async () => {
    const repo = newRepo();
    const s = fakeServer();
    await joined(repo, s);
    await addMatch(repo, 'm1', ['Ana', 'Bia', 'Caio', 'Davi'], s.group.id);
    await addMatch(repo, 'm2', ['Ana', 'Bia', 'Eva', 'Fabio'], s.group.id);

    s.state.offline = true;
    const off = await runSync(repo, s.remoteFor('u1'));
    expect(off).toMatchObject({ ok: false, network: true });
    expect(await repo.countOutbox()).toBe(2);

    s.state.offline = false;
    const on = await runSync(repo, s.remoteFor('u1'));
    expect(on).toMatchObject({ ok: true, sent: 2 });
    expect(await repo.countOutbox()).toBe(0);
    expect(s.state.matches.size).toBe(2);
  });

  it('queda no meio do envio: o que já foi aceito não duplica ao repetir', async () => {
    const repo = newRepo();
    const s = fakeServer();
    await joined(repo, s);
    await addMatch(repo, 'm1', ['Ana', 'Bia', 'Caio', 'Davi'], s.group.id);
    await addMatch(repo, 'm2', ['Ana', 'Bia', 'Eva', 'Fabio'], s.group.id);
    // 4 jogadores+... deixa passar login e jogadores, cai no 1º envio
    s.state.failNext = 0;
    const remote = s.remoteFor('u1');
    let calls = 0;
    const flaky: Remote = {
      ...remote,
      async upsertMatch(g, r) {
        await remote.upsertMatch(g, r);
        if (++calls === 1) throw new TypeError('Failed to fetch'); // servidor gravou, resposta se perdeu
      },
    };
    const first = await runSync(repo, flaky);
    expect(first.ok).toBe(false);
    const second = await runSync(repo, flaky);
    expect(second.ok).toBe(true);
    expect(s.state.matches.size).toBe(2);
    expect(await repo.countOutbox()).toBe(0);
  });

  it('jogador que já existe no grupo: adota o ID oficial e corrige as partidas', async () => {
    const repo = newRepo();
    const s = fakeServer();
    // outro aparelho já cadastrou "Ana" no grupo
    s.state.players.set('ana', { id: 'official-ana', name: 'Ana', nameKey: 'ana', createdAt: 1, key: 'ana' });
    await joined(repo, s);
    await addMatch(repo, 'm1', ['Ana', 'Bia', 'Caio', 'Davi'], s.group.id);
    const localAnaId = (await repo.listPlayers()).find((p) => p.nameKey === 'ana')?.id;
    expect(localAnaId).not.toBe('official-ana');

    await runSync(repo, s.remoteFor('u1'));

    const players = await repo.listPlayers();
    expect(players.filter((p) => p.nameKey === 'ana')).toHaveLength(1);
    expect(players.find((p) => p.nameKey === 'ana')?.id).toBe('official-ana');
    const rec = await repo.getMatch('m1');
    expect(rec?.players.A[0]).toBe('official-ana');
    expect(s.state.matches.get('m1')?.record.players.A[0]).toBe('official-ana');
  });

  it('baixa as partidas e jogadores de outros membros', async () => {
    const s = fakeServer();
    const a = newRepo();
    const b = newRepo();
    await joined(a, s);
    await joined(b, s);
    await addMatch(a, 'm1', ['Ana', 'Bia', 'Caio', 'Davi'], s.group.id);
    await runSync(a, s.remoteFor('uA'));

    const r = await runSync(b, s.remoteFor('uB'));
    expect(r.pulled).toBe(1);
    const got = await b.getMatch('m1');
    expect(got?.createdBy).toBe('uA');
    expect(got?.groupId).toBe('g1');
    expect((await b.listPlayers()).map((p) => p.name).sort()).toEqual(['Ana', 'Bia', 'Caio', 'Davi']);
    // quem baixou não tem nada na fila
    expect(await b.countOutbox()).toBe(0);
  });

  it('só quem registrou exclui; a exclusão aparece nos outros aparelhos', async () => {
    const s = fakeServer();
    const a = newRepo();
    const b = newRepo();
    await joined(a, s);
    await joined(b, s);
    await addMatch(a, 'm1', ['Ana', 'Bia', 'Caio', 'Davi'], s.group.id);
    await runSync(a, s.remoteFor('uA'));
    await runSync(b, s.remoteFor('uB'));

    // B tenta excluir: o servidor recusa (RLS) e a partida volta no próximo pull
    await b.deleteMatch('m1');
    await runSync(b, s.remoteFor('uB'));
    expect(s.state.matches.has('m1')).toBe(true);
    expect(await b.getMatch('m1')).toBeDefined();

    // A exclui: some do servidor e, depois, do aparelho de B
    await a.deleteMatch('m1');
    expect(await a.countOutbox()).toBe(1);
    await runSync(a, s.remoteFor('uA'));
    expect(s.state.matches.has('m1')).toBe(false);
    const r = await runSync(b, s.remoteFor('uB'));
    expect(r.removed).toBe(1);
    expect(await b.getMatch('m1')).toBeUndefined();
  });

  it('partida na fila vale mais que a cópia do servidor', async () => {
    const s = fakeServer();
    const repo = newRepo();
    await joined(repo, s);
    await addMatch(repo, 'm1', ['Ana', 'Bia', 'Caio', 'Davi'], s.group.id);
    await runSync(repo, s.remoteFor('u1'));
    // edita localmente (ex.: regravada) e fica pendente
    const rec = (await repo.getMatch('m1')) as MatchRecord;
    await repo.saveMatch({ ...rec, endedAt: 9999 }, []);
    s.state.offline = true;
    await runSync(repo, s.remoteFor('u1'));
    expect((await repo.getMatch('m1'))?.endedAt).toBe(9999);
  });

  it('erro do servidor (não é falta de internet) fica na fila com o motivo', async () => {
    const s = fakeServer();
    const repo = newRepo();
    await joined(repo, s);
    await addMatch(repo, 'm1', ['Ana', 'Bia', 'Caio', 'Davi'], s.group.id);
    s.state.rejectUpsert = true;
    const r = await runSync(repo, s.remoteFor('u1'));
    expect(r).toMatchObject({ ok: false, failed: 1 });
    expect(r.network).toBeUndefined();
    const [op] = await repo.listOutbox();
    expect(op?.attempts).toBe(1);
    expect(op?.lastError).toMatch(/row-level security/);
  });

  it('sessão expirada pede login de novo e não perde a fila', async () => {
    const s = fakeServer();
    const repo = newRepo();
    await joined(repo, s);
    await addMatch(repo, 'm1', ['Ana', 'Bia', 'Caio', 'Davi'], s.group.id);
    const expired: Remote = { ...s.remoteFor('u1'), ensureSession: async () => { throw new AuthRequiredError(); } };
    const r = await runSync(repo, expired);
    expect(r).toMatchObject({ ok: false, authRequired: true });
    expect(await repo.countOutbox()).toBe(1);
    // depois de entrar de novo, o que estava na fila é enviado
    expect(await runSync(repo, s.remoteFor('u1'))).toMatchObject({ ok: true, sent: 1 });
  });

  it('a conta fica guardada no aparelho e some ao sair', async () => {
    const repo = newRepo();
    expect(await repo.getAccount()).toBeNull();
    await repo.setAccount({ userId: 'u1', email: 'ana@exemplo.com' });
    expect(await repo.getAccount()).toEqual({ userId: 'u1', email: 'ana@exemplo.com' });
    expect(await repo.getUserId()).toBe('u1');
    await repo.clearAccount();
    expect(await repo.getAccount()).toBeNull();
    expect(await repo.getUserId()).toBeNull();
  });

  it('ao entrar no grupo, as partidas locais antigas entram na fila', async () => {
    const s = fakeServer();
    const repo = newRepo();
    await addMatch(repo, 'old1', ['Ana', 'Bia', 'Caio', 'Davi'], null);
    await addMatch(repo, 'old2', ['Ana', 'Bia', 'Eva', 'Fabio'], null);
    expect(await repo.countOutbox()).toBe(0);
    await joined(repo, s);
    expect(await repo.queueLocalMatches(s.group.id)).toBe(2);
    await runSync(repo, s.remoteFor('u1'));
    expect(s.state.matches.size).toBe(2);
  });

  it('sair do grupo limpa a fila e solta os dados, que continuam no aparelho', async () => {
    const s = fakeServer();
    const repo = newRepo();
    await joined(repo, s);
    await addMatch(repo, 'm1', ['Ana', 'Bia', 'Caio', 'Davi'], s.group.id);
    await repo.leaveGroup();
    expect(await repo.getGroup()).toBeNull();
    expect(await repo.countOutbox()).toBe(0);
    expect((await repo.getMatch('m1'))?.groupId).toBeNull();
  });
});

describe('sincronização incremental', () => {
  const day = 24 * 60 * 60 * 1000;

  /** A pessoa u1 registra uma partida e u2 (outro aparelho) já fez a primeira consulta completa. */
  async function twoDevices() {
    const s = fakeServer();
    const a = newRepo();
    const b = newRepo();
    await joined(a, s);
    await joined(b, s);
    await addMatch(a, 'm1', ['Ana', 'Bia', 'Caio', 'Davi'], s.group.id);
    await runSync(a, s.remoteFor('u1', true));
    await runSync(b, s.remoteFor('u2', true)); // 1ª vez: completa
    return { s, a, b };
  }

  it('a primeira consulta é completa; as seguintes só pedem o que mudou', async () => {
    const { s, b } = await twoDevices();
    expect(s.state.fullPulls).toBeGreaterThanOrEqual(1);
    const full = s.state.fullPulls;
    const r = await runSync(b, s.remoteFor('u2', true));
    expect(r).toMatchObject({ ok: true, pulled: 0, removed: 0 });
    expect(s.state.fullPulls).toBe(full); // não baixou tudo de novo
    expect(s.state.deltaPulls).toBeGreaterThanOrEqual(1);
  });

  it('traz a partida nova de outro aparelho sem baixar a lista inteira', async () => {
    const { s, a, b } = await twoDevices();
    const full = s.state.fullPulls;
    await addMatch(a, 'm2', ['Ana', 'Bia', 'Eva', 'Fabio'], s.group.id);
    await runSync(a, s.remoteFor('u1', true));
    const r = await runSync(b, s.remoteFor('u2', true));
    expect(r.pulled).toBe(1);
    expect((await b.listMatches()).map((m) => m.id).sort()).toEqual(['m1', 'm2']);
    expect(s.state.fullPulls).toBe(full);
  });

  it('a exclusão feita por quem registrou chega pela consulta incremental', async () => {
    const { s, a, b } = await twoDevices();
    await a.deleteMatch('m1');
    await runSync(a, s.remoteFor('u1', true));
    const full = s.state.fullPulls;
    const r = await runSync(b, s.remoteFor('u2', true));
    expect(r.removed).toBe(1);
    expect(await b.getMatch('m1')).toBeUndefined();
    expect(s.state.fullPulls).toBe(full);
  });

  it('o que está na fila deste aparelho vale mais que a cópia do servidor', async () => {
    const { s, a, b } = await twoDevices();
    await a.deleteMatch('m1'); // u1 exclui e envia
    await runSync(a, s.remoteFor('u1', true));
    // u2 mexe na mesma partida localmente (fica na fila) antes de sincronizar
    await b.saveMatch((await b.getMatch('m1')) as MatchRecord, []);
    expect(await b.countOutbox()).toBe(1);
    s.state.rejectUpsert = true; // no servidor real, u2 não pode alterar a partida de u1: o envio fica na fila
    await runSync(b, s.remoteFor('u2', true));
    expect(await b.countOutbox()).toBe(1);
    expect(await b.getMatch('m1')).toBeDefined(); // não apagou algo ainda pendente de envio
  });

  it('servidor sem a migração: volta para a consulta completa e continua funcionando', async () => {
    const { s, a, b } = await twoDevices();
    s.state.deltaError = true;
    await addMatch(a, 'm2', ['Ana', 'Bia', 'Eva', 'Fabio'], s.group.id);
    await runSync(a, s.remoteFor('u1', true));
    const full = s.state.fullPulls;
    const r = await runSync(b, s.remoteFor('u2', true));
    expect(r).toMatchObject({ ok: true, pulled: 1 });
    expect(s.state.fullPulls).toBe(full + 1);
  });

  it('sem internet na consulta incremental não vira consulta completa nem perde a marca', async () => {
    const { s, b } = await twoDevices();
    const full = s.state.fullPulls;
    s.state.offline = true;
    const r = await runSync(b, s.remoteFor('u2', true));
    expect(r).toMatchObject({ ok: false, network: true });
    s.state.offline = false;
    await runSync(b, s.remoteFor('u2', true));
    expect(s.state.fullPulls).toBe(full);
  });

  it('a cada 24 h faz uma consulta completa de conferência (pega exclusões perdidas)', async () => {
    const { s, a, b } = await twoDevices();
    const full = s.state.fullPulls;
    await a.deleteMatch('m1');
    await runSync(a, s.remoteFor('u1', true));
    s.state.deletions.clear(); // simula uma exclusão que o aviso/registro perdeu
    const later = () => Date.now() + 2 * day;
    const r = await runSync(b, s.remoteFor('u2', true), later);
    expect(s.state.fullPulls).toBe(full + 1);
    expect(r.removed).toBe(1); // a completa percebe que sumiu do servidor
  });

  it('sair do grupo apaga a marca (outro grupo começa com consulta completa)', async () => {
    const { s, b } = await twoDevices();
    expect(await b.getPullState(s.group.id)).not.toBeNull();
    await b.leaveGroup();
    expect(await b.getPullState(s.group.id)).toBeNull();
  });
});
