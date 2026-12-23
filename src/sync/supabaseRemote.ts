import type { RealtimeChannel, SupabaseClient } from '@supabase/supabase-js';
import { sanitizeRecord, type MatchRecord } from '../domain/record';
import { SUPABASE_ANON_KEY, SUPABASE_URL } from './config';
import { AuthRequiredError, type AccountInfo, type GroupInfo, type Remote, type RemotePlayer } from './types';

const PAGE = 500;

/** Erro com mensagem em português para mostrar na tela. */
export class RemoteError extends Error {}

function friendly(message: string): string {
  if (/invalid_code/i.test(message)) return 'Código de grupo não encontrado.';
  if (/not_authenticated/i.test(message)) return 'Sua sessão expirou. Entre de novo.';
  if (/rate limit|too many|security purposes/i.test(message)) return 'Muitas tentativas. Aguarde um minuto e tente de novo.';
  if (/already (been )?registered|already exists|email_exists/i.test(message)) return 'Já existe uma conta com este e-mail. Use “Entrar”.';
  if (/invalid login credentials/i.test(message)) return 'E-mail ou senha incorretos.';
  if (/email not confirmed/i.test(message)) return 'Confirme seu e-mail pelo link que enviamos e depois entre.';
  if (/password.*(short|weak|least)|weak_password/i.test(message)) return 'Senha muito fraca. Use pelo menos 8 caracteres.';
  if (/same.*password|different from the old/i.test(message)) return 'Escolha uma senha diferente da anterior.';
  if (/signups? not allowed|user not found/i.test(message)) return 'Não existe conta com este e-mail.';
  if (/invalid.*email|email.*invalid|unable to validate email/i.test(message)) return 'E-mail inválido.';
  return message;
}

/** Para onde o link do e-mail leva: a raiz do app (com a subpasta, se houver). */
function returnUrl(): string {
  return new URL(import.meta.env.BASE_URL, window.location.origin).href;
}

/** Cliente carregado só quando preciso: o app offline não paga esse custo. */
export function createSupabaseRemote(): Remote {
  let clientPromise: Promise<SupabaseClient> | null = null;
  const client = () =>
    (clientPromise ??= import('@supabase/supabase-js').then(({ createClient }) =>
      createClient(SUPABASE_URL, SUPABASE_ANON_KEY, { auth: { persistSession: true, autoRefreshToken: true } }),
    ));

  const fail = (e: { message: string }): never => {
    throw new RemoteError(friendly(e.message));
  };

  const groupFrom = (row: { id: string; code: string; name: string }): GroupInfo => ({
    id: row.id,
    code: row.code,
    name: row.name ?? '',
  });

  async function pullAll<T>(fetchPage: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>): Promise<T[]> {
    const out: T[] = [];
    for (let from = 0; ; from += PAGE) {
      const { data, error } = await fetchPage(from, from + PAGE - 1);
      if (error) fail(error);
      out.push(...(data ?? []));
      if ((data?.length ?? 0) < PAGE) return out;
    }
  }

  const accountOf = (u: { id: string; email?: string | null }): AccountInfo => ({ userId: u.id, email: u.email ?? '' });

  /** Quem está logado. Não cria conta sozinho: sem login, o app volta para a tela de entrada. */
  async function ensureSession(): Promise<string> {
    const c = await client();
    const { data, error } = await c.auth.getSession();
    if (data.session?.user) return data.session.user.id;
    // sem internet o token vencido não renova: isso não é "sessão expirada", o login só vale de novo quando voltar a conexão
    if (!navigator.onLine || (error && /fetch|network/i.test(error.message))) throw new TypeError('Failed to fetch');
    throw new AuthRequiredError();
  }

  return {
    ensureSession,

    async currentAccount() {
      const c = await client();
      const { data } = await c.auth.getSession(); // lê a sessão guardada e também o link do e-mail, se a página veio dele
      return data.session?.user ? accountOf(data.session.user) : null;
    },

    async signIn(email, password) {
      const c = await client();
      const { data, error } = await c.auth.signInWithPassword({ email, password });
      if (error || !data.user) return fail(error ?? { message: 'not_authenticated' });
      return accountOf(data.user);
    },

    async signUp(email, password) {
      const c = await client();
      const { data, error } = await c.auth.signUp({ email, password, options: { emailRedirectTo: returnUrl() } });
      if (error) fail(error);
      return { account: data.session && data.user ? accountOf(data.user) : null };
    },

    async requestPasswordReset(email) {
      const c = await client();
      const { error } = await c.auth.resetPasswordForEmail(email, { redirectTo: returnUrl() });
      if (error) fail(error);
    },

    async setPassword(password) {
      const c = await client();
      const { error } = await c.auth.updateUser({ password });
      if (error) fail(error);
    },

    async signOut() {
      const c = await client();
      const { error } = await c.auth.signOut({ scope: 'local' }); // só neste aparelho, sem precisar de internet
      if (error) fail(error);
    },

    async findMyGroup() {
      const c = await client();
      const { data, error } = await c.from('groups').select('id, code, name').order('created_at').limit(1);
      if (error) fail(error);
      const row = data?.[0] as { id: string; code: string; name: string } | undefined;
      return row ? groupFrom(row) : null;
    },

    async createGroup(name) {
      const c = await client();
      const { data, error } = await c.rpc('create_group', { p_name: name });
      if (error) fail(error);
      return groupFrom(data as { id: string; code: string; name: string });
    },

    async joinGroup(code) {
      const c = await client();
      const { data, error } = await c.rpc('join_group', { p_code: code });
      if (error) fail(error);
      return groupFrom(data as { id: string; code: string; name: string });
    },

    async ensurePlayer(groupId, p) {
      const c = await client();
      const { data, error } = await c.rpc('ensure_player', {
        p_group: groupId,
        p_id: p.id,
        p_name: p.name,
        p_key: p.nameKey,
      });
      if (error) fail(error);
      return data as string;
    },

    async upsertMatch(groupId, record) {
      const c = await client();
      const { error } = await c.from('matches').upsert(
        {
          id: record.id,
          group_id: groupId,
          status: record.status,
          ended_at: record.endedAt,
          // o conteúdo não carrega grupo nem autor: quem define é o servidor
          data: { ...record, groupId: undefined, createdBy: undefined },
        },
        { onConflict: 'id' },
      );
      if (error) fail(error);
    },

    async deleteMatch(id) {
      const c = await client();
      const { error } = await c.from('matches').delete().eq('id', id);
      if (error) fail(error);
    },

    async pull(groupId) {
      const c = await client();
      const players = await pullAll<PlayerRow>((from, to) =>
        c.from('players').select('id, name, name_key, created_at').eq('group_id', groupId).order('created_at').order('id').range(from, to),
      );
      let rows: MatchRow[];
      let hasStamp = true;
      try {
        rows = await pullAll<MatchRow>((from, to) =>
          c.from('matches').select('id, created_by, data, updated_at').eq('group_id', groupId).order('ended_at', { ascending: false }).order('id').range(from, to),
        );
      } catch (e) {
        if (!/updated_at/i.test(e instanceof Error ? e.message : '')) throw e;
        // servidor ainda sem a migração 0002: funciona como antes, sem a marca de tempo
        hasStamp = false;
        rows = await pullAll<MatchRow>((from, to) =>
          c.from('matches').select('id, created_by, data').eq('group_id', groupId).order('ended_at', { ascending: false }).order('id').range(from, to),
        );
      }
      const stamps = [...players.map((p) => p.created_at), ...(hasStamp ? rows.map((r) => r.updated_at) : [])];
      return { ...shape(groupId, players, rows), cursor: hasStamp ? latest(stamps) : undefined };
    },

    async pullSince(groupId, since) {
      const c = await client();
      const iso = new Date(since).toISOString();
      const players = await pullAll<PlayerRow>((from, to) =>
        c.from('players').select('id, name, name_key, created_at').eq('group_id', groupId).gt('created_at', iso).order('created_at').order('id').range(from, to),
      );
      const rows = await pullAll<MatchRow>((from, to) =>
        c.from('matches').select('id, created_by, data, updated_at').eq('group_id', groupId).gt('updated_at', iso).order('updated_at').order('id').range(from, to),
      );
      const gone = await pullAll<{ match_id: string; deleted_at: string }>((from, to) =>
        c.from('match_deletions').select('match_id, deleted_at').eq('group_id', groupId).gt('deleted_at', iso).order('deleted_at').order('match_id').range(from, to),
      );
      const stamps = [...players.map((p) => p.created_at), ...rows.map((r) => r.updated_at), ...gone.map((g) => g.deleted_at)];
      return { ...shape(groupId, players, rows), deletedIds: gone.map((g) => g.match_id), cursor: latest(stamps) };
    },

    subscribe(groupId, onChange, onStatus) {
      let closed = false;
      let channel: RealtimeChannel | null = null;
      void client()
        .then((c) => {
          if (closed) return;
          const watch = (table: string) => ({ event: '*' as const, schema: 'public', table, filter: `group_id=eq.${groupId}` });
          // só avisa; quem ouve decide consultar (e a consulta incremental é quase de graça)
          channel = c
            .channel(`grupo-${groupId}`)
            .on('postgres_changes', watch('matches'), () => onChange())
            .on('postgres_changes', watch('match_deletions'), () => onChange())
            .on('postgres_changes', watch('players'), () => onChange())
            .subscribe((status) => {
              // só conta como "ligado" quando o servidor confirmou a inscrição; erro, tempo esgotado ou queda = desligado
              if (!closed) onStatus?.(status === 'SUBSCRIBED');
            });
        })
        .catch(() => onStatus?.(false));
      return () => {
        closed = true;
        const ch = channel;
        channel = null;
        if (ch) void client().then((c) => c.removeChannel(ch)).catch(() => undefined);
      };
    },
  };
}

type PlayerRow = { id: string; name: string; name_key: string; created_at: string };
type MatchRow = { id: string; created_by: string; data: unknown; updated_at?: string };

/** Maior carimbo de tempo (ms) de uma lista de datas do servidor; null se a lista é vazia. */
function latest(stamps: Array<string | undefined>): number | null {
  let max: number | null = null;
  for (const s of stamps) {
    const t = s ? Date.parse(s) : NaN;
    if (Number.isFinite(t) && (max === null || t > max)) max = t;
  }
  return max;
}

/** Converte as linhas do servidor, descartando partidas que não passam na validação. */
function shape(groupId: string, players: PlayerRow[], rows: MatchRow[]): { players: RemotePlayer[]; matches: MatchRecord[] } {
  const matches: MatchRecord[] = [];
  for (const row of rows) {
    const rec = sanitizeRecord(row.data);
    if (rec) matches.push({ ...rec, id: row.id, groupId, createdBy: row.created_by });
  }
  return {
    players: players.map((p) => ({ id: p.id, name: p.name, nameKey: p.name_key, createdAt: Date.parse(p.created_at) || Date.now() })),
    matches,
  };
}
