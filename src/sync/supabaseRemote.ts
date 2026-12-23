import type { SupabaseClient } from '@supabase/supabase-js';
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
      const players = await pullAll<{ id: string; name: string; name_key: string; created_at: string }>((from, to) =>
        c.from('players').select('id, name, name_key, created_at').eq('group_id', groupId).order('created_at').range(from, to),
      );
      const rows = await pullAll<{ id: string; created_by: string; data: unknown }>((from, to) =>
        c.from('matches').select('id, created_by, data').eq('group_id', groupId).order('ended_at', { ascending: false }).range(from, to),
      );

      const matches: MatchRecord[] = [];
      for (const row of rows) {
        const rec = sanitizeRecord(row.data);
        if (rec) matches.push({ ...rec, id: row.id, groupId, createdBy: row.created_by });
      }
      const out: RemotePlayer[] = players.map((p) => ({
        id: p.id,
        name: p.name,
        nameKey: p.name_key,
        createdAt: Date.parse(p.created_at) || Date.now(),
      }));
      return { players: out, matches };
    },
  };
}
