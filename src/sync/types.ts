import type { MatchRecord } from '../domain/record';

export interface GroupInfo {
  id: string;
  code: string;
  name: string;
}

export interface RemotePlayer {
  id: string;
  name: string;
  nameKey: string;
  createdAt: number;
}

/** Item da fila de envio: um por partida (enviar ou excluir). */
export interface OutboxOp {
  /** 'm:<id>' (enviar) ou 'd:<id>' (excluir): no máximo um item por partida. */
  key: string;
  type: 'upsert' | 'delete';
  matchId: string;
  queuedAt: number;
  attempts: number;
  lastError: string | null;
}

/** Situação da conta: anônima ou protegida por e-mail. */
export interface AccountInfo {
  email: string | null;
  /** E-mail informado que ainda não foi confirmado. */
  pendingEmail: string | null;
  isAnonymous: boolean;
}

/** Proteção opcional da conta por e-mail (o app funciona sem ela). */
export interface AccountRemote {
  getAccount(): Promise<AccountInfo | null>;
  /** Liga um e-mail à conta atual e envia a confirmação. */
  linkEmail(email: string): Promise<void>;
  /** Entra numa conta já protegida (outro aparelho ou dados apagados). */
  requestSignIn(email: string): Promise<void>;
  /** Confirma com o código recebido por e-mail. */
  verifyCode(email: string, code: string, kind: 'link' | 'signin'): Promise<void>;
}

/** O que o motor de sincronização precisa do servidor. */
export interface Remote extends Partial<AccountRemote> {
  /** Garante o login anônimo e devolve o ID do usuário. */
  ensureSession(): Promise<string>;
  createGroup(name: string): Promise<GroupInfo>;
  joinGroup(code: string): Promise<GroupInfo>;
  /** Devolve o ID oficial do jogador no grupo (pode diferir do ID local). */
  ensurePlayer(groupId: string, p: { id: string; name: string; nameKey: string }): Promise<string>;
  /** Grava pelo UUID da partida: reenviar não duplica. */
  upsertMatch(groupId: string, record: MatchRecord): Promise<void>;
  deleteMatch(id: string): Promise<void>;
  /** Jogadores e partidas do grupo, já validados. */
  pull(groupId: string): Promise<{ players: RemotePlayer[]; matches: MatchRecord[] }>;
}

export interface SyncResult {
  ok: boolean;
  skipped?: 'no-group';
  sent: number;
  failed: number;
  pulled: number;
  removed: number;
  error?: string;
  /** Falha por falta de conexão (a fila continua e tenta de novo depois). */
  network?: boolean;
}
