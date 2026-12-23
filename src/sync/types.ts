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

/** Conta do usuário (e-mail e senha). */
export interface AccountInfo {
  userId: string;
  email: string;
}

/** Entrar, criar conta e sair. O login fica guardado no aparelho e vale offline. */
export interface AuthRemote {
  /** Conta da sessão já guardada no aparelho (não precisa de internet); também lê o link do e-mail. */
  currentAccount(): Promise<AccountInfo | null>;
  signIn(email: string, password: string): Promise<AccountInfo>;
  /** Com "Confirm email" ligado no Supabase, a conta só vale depois do link; aí `account` vem null. */
  signUp(email: string, password: string): Promise<{ account: AccountInfo | null }>;
  /** Envia o link para criar uma senha nova. */
  requestPasswordReset(email: string): Promise<void>;
  setPassword(password: string): Promise<void>;
  signOut(): Promise<void>;
  /** Grupo de que esta conta já é membro (recupera o grupo num aparelho novo). */
  findMyGroup(): Promise<GroupInfo | null>;
}

/** O que o motor de sincronização precisa do servidor. */
export interface Remote extends Partial<AuthRemote> {
  /** Devolve o ID de quem está logado; sem login (ou sessão expirada) lança AuthRequiredError. */
  ensureSession(): Promise<string>;
  createGroup(name: string): Promise<GroupInfo>;
  joinGroup(code: string): Promise<GroupInfo>;
  /** Devolve o ID oficial do jogador no grupo (pode diferir do ID local). */
  ensurePlayer(groupId: string, p: { id: string; name: string; nameKey: string }): Promise<string>;
  /** Grava pelo UUID da partida: reenviar não duplica. */
  upsertMatch(groupId: string, record: MatchRecord): Promise<void>;
  deleteMatch(id: string): Promise<void>;
  /**
   * Jogadores e partidas do grupo, já validados (consulta completa).
   * `cursor` é o maior carimbo de tempo visto; ausente se o servidor ainda não tem a migração 0002.
   */
  pull(groupId: string): Promise<{ players: RemotePlayer[]; matches: MatchRecord[]; cursor?: number | null }>;
  /** Só o que mudou depois de `since` (ms), mais os IDs de partidas excluídas. */
  pullSince?(groupId: string, since: number): Promise<{ players: RemotePlayer[]; matches: MatchRecord[]; deletedIds: string[]; cursor: number | null }>;
  /**
   * Avisa em tempo real que algo mudou no grupo (só um "toque na campainha": quem ouve
   * faz a consulta incremental). Devolve a função que encerra a conexão.
   */
  subscribe?(groupId: string, onChange: () => void, onStatus?: (live: boolean) => void): () => void;
}

export interface SyncResult {
  ok: boolean;
  skipped?: 'no-group';
  sent: number;
  failed: number;
  pulled: number;
  removed: number;
  error?: string;
  /** O servidor não reconhece mais o login: é preciso entrar de novo. */
  authRequired?: boolean;
  /** Falha por falta de conexão (a fila continua e tenta de novo depois). */
  network?: boolean;
}

/** A sessão não existe ou expirou: a tela de login volta (os dados do aparelho continuam). */
export class AuthRequiredError extends Error {
  readonly code = 'auth_required';
  constructor() {
    super('Sua sessão expirou. Entre de novo.');
  }
}
