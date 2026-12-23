import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { isValidGroupCode, normalizeGroupCode } from '../domain/groupCode';
import type { SyncView } from '../domain/sync';
import { isNetworkError, runSync } from '../sync/engine';
import { normalizeEmail } from '../domain/email';
import type { AccountInfo, AccountRemote, GroupInfo, Remote } from '../sync/types';
import type { Repo } from '../storage/repo';

/**
 * Estado e ações do grupo online. Envia ao abrir o app, ao voltar a conexão
 * e quando se chama `run` (botão "Sincronizar"). `remote` null = online desligado.
 */
export function useSync(repo: Repo, remote: Remote | null, enabled: boolean) {
  const [group, setGroup] = useState<GroupInfo | null>(null);
  const [userId, setUserId] = useState<string | null>(null);
  const [pending, setPending] = useState(0);
  const [lastSync, setLastSync] = useState<number | null>(null);
  const [syncing, setSyncing] = useState(false);
  const [failed, setFailed] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [online, setOnline] = useState(() => navigator.onLine);
  /** Sobe quando a sincronização muda os dados locais, para as telas recarregarem. */
  const [version, setVersion] = useState(0);
  const running = useRef(false);

  const refresh = useCallback(async () => {
    try {
      const [g, p, u, l] = await Promise.all([repo.getGroup(), repo.countOutbox(), repo.getUserId(), repo.getLastSync()]);
      setGroup(g);
      setPending(p);
      setUserId(u);
      setLastSync(l);
    } catch {
      /* sem armazenamento: o app continua local */
    }
  }, [repo]);

  const run = useCallback(async () => {
    if (!remote || running.current) return;
    running.current = true;
    setSyncing(true);
    try {
      const r = await runSync(repo, remote);
      if (r.skipped) return;
      setFailed(!r.ok); // offline de verdade o indicador mostra "Offline"; servidor fora do ar aparece como erro
      setError(r.ok ? null : r.network ? 'Sem conexão com o servidor. Os envios continuam na fila e serão tentados de novo.' : (r.error ?? null));
      if (r.sent + r.pulled + r.removed > 0) setVersion((v) => v + 1);
    } finally {
      running.current = false;
      setSyncing(false);
      await refresh();
    }
  }, [remote, repo, refresh]);

  // ao abrir o app
  useEffect(() => {
    if (!enabled) return;
    void refresh().then(() => run());
  }, [enabled, refresh, run]);

  // ao voltar a conexão
  useEffect(() => {
    const on = () => {
      setOnline(true);
      void run();
    };
    const off = () => setOnline(false);
    window.addEventListener('online', on);
    window.addEventListener('offline', off);
    return () => {
      window.removeEventListener('online', on);
      window.removeEventListener('offline', off);
    };
  }, [run]);

  /** Devolve uma mensagem de erro, ou null se deu certo. */
  const enter = useCallback(
    async (open: (r: Remote) => Promise<GroupInfo>, uploadExisting: boolean): Promise<string | null> => {
      if (!remote) return 'O recurso online não está configurado neste app.';
      try {
        setUserId(await remote.ensureSession());
        const g = await open(remote);
        await repo.setGroup(g);
        if (uploadExisting) await repo.queueLocalMatches(g.id);
        await refresh();
        void run();
        return null;
      } catch (e) {
        if (isNetworkError(e)) return 'Sem conexão com o servidor. Tente de novo quando estiver online.';
        return e instanceof Error ? e.message : 'Não foi possível concluir.';
      }
    },
    [remote, repo, refresh, run],
  );

  const createGroup = useCallback((name: string, upload: boolean) => enter((r) => r.createGroup(name.trim()), upload), [enter]);

  const joinGroup = useCallback(
    async (code: string, upload: boolean) => {
      if (!isValidGroupCode(code)) return 'Código inválido. Ele tem 8 letras e números (ex.: ABCD-EFGH).';
      return enter((r) => r.joinGroup(normalizeGroupCode(code)), upload);
    },
    [enter],
  );

  const leave = useCallback(async () => {
    await repo.leaveGroup();
    setFailed(false);
    setError(null);
    await refresh();
    setVersion((v) => v + 1);
  }, [repo, refresh]);

  // ---- conta protegida por e-mail (opcional) ----
  const [account, setAccount] = useState<AccountInfo | null>(null);

  const loadAccount = useCallback(async () => {
    if (!remote?.getAccount) return;
    try {
      setAccount(await remote.getAccount());
    } catch {
      /* offline: mantém o último estado conhecido */
    }
  }, [remote]);

  // ao abrir o app (inclui voltar do link do e-mail) e quando o grupo muda
  useEffect(() => {
    if (enabled && group) void loadAccount();
  }, [enabled, group, loadAccount]);

  // volta do link do e-mail: o Supabase lê o token da URL ao criar o cliente
  const [accountNotice, setAccountNotice] = useState<string | null>(null);
  useEffect(() => {
    if (!enabled || !remote) return;
    const hash = window.location.hash;
    if (!/access_token=|error_code=|error_description=/.test(hash)) return;
    const params = new URLSearchParams(hash.replace(/^#/, ''));
    if (params.get('error_code') || params.get('error')) {
      setAccountNotice(
        params.get('error_code') === 'otp_expired'
          ? 'O link do e-mail expirou ou já foi usado. Peça um novo.'
          : 'Não foi possível confirmar pelo link. Peça um novo.',
      );
      history.replaceState(null, '', window.location.pathname + window.location.search);
      return;
    }
    void (async () => {
      try {
        const a = await remote.getAccount?.();
        setAccount(a ?? null);
        setUserId(await remote.ensureSession());
        setAccountNotice(a && !a.isAnonymous ? 'E-mail confirmado! Sua conta está protegida.' : null);
        setVersion((v) => v + 1);
        void run();
      } catch {
        setAccountNotice('Não foi possível confirmar agora. Tente de novo com internet.');
      }
      history.replaceState(null, '', window.location.pathname + window.location.search);
    })();
  }, [enabled, remote, run]);

  /** Roda uma ação de conta e traduz o erro. Devolve a mensagem, ou null se deu certo. */
  const accountAction = useCallback(
    async (fn: (r: AccountRemote) => Promise<void>): Promise<string | null> => {
      if (!remote?.getAccount || !remote.linkEmail || !remote.requestSignIn ) {
        return 'O recurso online não está configurado neste app.';
      }
      try {
        await fn(remote as AccountRemote);
        return null;
      } catch (e) {
        if (isNetworkError(e)) return 'Sem conexão com o servidor. Tente de novo quando estiver online.';
        return e instanceof Error ? e.message : 'Não foi possível concluir.';
      }
    },
    [remote],
  );

  const linkEmail = useCallback(
    async (email: string) => {
      const m = await accountAction((r) => r.linkEmail(normalizeEmail(email)));
      if (m === null) await loadAccount();
      return m;
    },
    [accountAction, loadAccount],
  );
  const requestSignIn = useCallback((email: string) => accountAction((r) => r.requestSignIn(normalizeEmail(email))), [accountAction]);

  const view: SyncView = useMemo(() => ({ online, syncing, pending, failed }), [online, syncing, pending, failed]);

  return {
    configured: remote !== null,
    group,
    userId,
    pending,
    lastSync,
    error,
    view,
    version,
    refresh,
    run,
    createGroup,
    joinGroup,
    leave,
    account,
    loadAccount,
    linkEmail,
    requestSignIn,
    accountNotice,
    clearAccountNotice: () => setAccountNotice(null),
  };
}

export type SyncApi = ReturnType<typeof useSync>;
