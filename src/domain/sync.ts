import type { MatchRecord } from './record';

/** Troca IDs de jogadores numa partida (quando o servidor devolve o ID oficial). */
export function remapRecord(record: MatchRecord, map: ReadonlyMap<string, string>): MatchRecord {
  const m = (id: string) => map.get(id) ?? id;
  const a = record.players.A.map(m) as [string, string];
  const b = record.players.B.map(m) as [string, string];
  const same = a[0] === record.players.A[0] && a[1] === record.players.A[1] && b[0] === record.players.B[0] && b[1] === record.players.B[1];
  return same ? record : { ...record, players: { A: a, B: b } };
}

/**
 * Só quem registrou a partida pode excluí-la. Partidas só deste aparelho,
 * ou ainda não enviadas, são do próprio usuário.
 */
export function canDeleteRecord(record: MatchRecord, userId: string | null): boolean {
  if (!record.groupId || !record.createdBy) return true;
  return record.createdBy === userId;
}

export interface SyncView {
  online: boolean;
  syncing: boolean;
  pending: number;
  /** Última tentativa falhou por motivo que não é falta de internet. */
  failed: boolean;
}

export type SyncKind = 'offline' | 'syncing' | 'pending' | 'error' | 'synced';

const plural = (n: number) => `${n} ${n === 1 ? 'partida' : 'partidas'}`;

/** Texto do indicador: "Offline", "Pendente: X partidas" ou "Sincronizado". */
export function syncLabel(v: SyncView): { kind: SyncKind; text: string } {
  if (!v.online) {
    return { kind: 'offline', text: v.pending > 0 ? `Offline · Pendente: ${plural(v.pending)}` : 'Offline' };
  }
  if (v.syncing) return { kind: 'syncing', text: 'Sincronizando…' };
  if (v.failed) return { kind: 'error', text: v.pending > 0 ? `Erro ao enviar · Pendente: ${plural(v.pending)}` : 'Erro ao sincronizar' };
  if (v.pending > 0) return { kind: 'pending', text: `Pendente: ${plural(v.pending)}` };
  return { kind: 'synced', text: 'Sincronizado' };
}
