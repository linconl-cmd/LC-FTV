import type { Repo } from '../storage/repo';
import type { Player } from '../domain/players';
import { AuthRequiredError, type Remote, type SyncResult } from './types';

/** Falha por falta de conexão (não é erro do servidor). */
export function isNetworkError(e: unknown): boolean {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) return true;
  const msg = e instanceof Error ? e.message : String(e ?? '');
  return e instanceof TypeError || /failed to fetch|networkerror|network request failed|load failed|fetch failed/i.test(msg);
}

const messageOf = (e: unknown): string => (e instanceof Error ? e.message : String(e));

/**
 * Uma rodada de sincronização:
 *  1. confere o login;
 *  2. confirma os jogadores no grupo (o servidor pode devolver outro ID, que é adotado);
 *  3. envia a fila (partidas novas e exclusões), pelo UUID, sem duplicar;
 *  4. baixa jogadores e partidas do grupo e acerta o que foi excluído por quem registrou.
 * Se faltar conexão, a fila continua intacta para a próxima tentativa.
 */
export async function runSync(repo: Repo, remote: Remote, now: () => number = Date.now): Promise<SyncResult> {
  const group = await repo.getGroup();
  const result: SyncResult = { ok: true, sent: 0, failed: 0, pulled: 0, removed: 0 };
  if (!group) return { ...result, skipped: 'no-group' };

  try {
    await repo.setUserId(await remote.ensureSession());

    // 2. jogadores
    for (const p of await repo.listPlayers()) {
      if (p.groupId === group.id) continue;
      const officialId = await remote.ensurePlayer(group.id, { id: p.id, name: p.name, nameKey: p.nameKey });
      await repo.adoptPlayerId(p.id, officialId, group.id);
    }

    // 3. fila de envio
    for (const item of await repo.listOutbox()) {
      try {
        if (item.type === 'upsert') {
          const rec = await repo.getMatch(item.matchId);
          if (rec) await remote.upsertMatch(group.id, { ...rec, groupId: group.id });
        } else {
          await remote.deleteMatch(item.matchId);
        }
        await repo.removeOp(item.key);
        result.sent++;
      } catch (e) {
        await repo.failOp(item.key, messageOf(e));
        if (isNetworkError(e)) throw e;
        result.failed++;
        result.error = messageOf(e);
      }
    }

    // 4. baixar o grupo
    const remoteData = await remote.pull(group.id);
    const pending = new Set((await repo.listOutbox()).map((o) => o.matchId));

    const localPlayers = new Set((await repo.listPlayers()).map((p) => p.id));
    const newPlayers: Player[] = remoteData.players
      .filter((p) => !localPlayers.has(p.id))
      .map((p) => ({ id: p.id, name: p.name, nameKey: p.nameKey, createdAt: p.createdAt, lastUsedAt: p.createdAt, groupId: group.id }));
    if (newPlayers.length > 0) await repo.putPlayers(newPlayers);

    const localMatches = await repo.listMatches();
    const localIds = new Set(localMatches.map((m) => m.id));
    // o que ainda está na fila (enviar ou excluir) vale mais que a cópia do servidor
    const incoming = remoteData.matches.filter((m) => !pending.has(m.id)).map((m) => ({ ...m, groupId: group.id }));
    await repo.putMatches(incoming);
    result.pulled = incoming.filter((m) => !localIds.has(m.id)).length;

    // partidas já enviadas que sumiram do servidor foram excluídas por quem as registrou
    const remoteIds = new Set(remoteData.matches.map((m) => m.id));
    const gone = localMatches.filter((m) => m.groupId === group.id && !pending.has(m.id) && !remoteIds.has(m.id)).map((m) => m.id);
    await repo.deleteLocalMatches(gone);
    result.removed = gone.length;

    if (result.failed === 0) await repo.setLastSync(now());
    result.ok = result.failed === 0;
    return result;
  } catch (e) {
    return { ...result, ok: false, error: messageOf(e), network: isNetworkError(e), authRequired: e instanceof AuthRequiredError };
  }
}
