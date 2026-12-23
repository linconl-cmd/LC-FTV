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
  };
  const guard = () => {
    if (state.offline) throw new TypeError('Failed to fetch');
    if (state.failNext > 0) {
      state.failNext--;
      throw new TypeError('Failed to fetch');
    }
  };
  const group: GroupInfo = { id: 'g1', code: 'ABCDEFGH', name: 'Racha' };
  const remoteFor = (userId: string): Remote => ({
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
      state.players.set(p.nameKey, { id: p.id, name: p.name, nameKey: p.nameKey, createdAt: 1, key: p.nameKey });
      return p.id;
    },
    async upsertMatch(_g, record) {
      guard();
      if (state.rejectUpsert) throw new Error('new row violates row-level security policy');
      state.upserts++;
      const cur = state.matches.get(record.id);
      state.matches.set(record.id, { record: { ...record, groupId: undefined, createdBy: undefined }, createdBy: cur?.createdBy ?? userId });
    },
    async deleteMatch(id) {
      guard();
      const cur = state.matches.get(id);
      if (cur && cur.createdBy === userId) state.matches.delete(id); // RLS: só quem registrou
    },
    async pull() {
      guard();
      return {
        players: [...state.players.values()].map(({ key: _k, ...p }) => p),
        matches: [...state.matches.entries()].map(([id, v]) => ({ ...v.record, id, createdBy: v.createdBy })),
      };
    },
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
