import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { isValidGroupCode, normalizeGroupCode } from '../domain/groupCode';
import type { SyncView } from '../domain/sync';
import { isNetworkError, runSync } from '../sync/engine';
import { needsLogin, type LocalAccount } from '../domain/auth';
import { normalizeEmail } from '../domain/email';
import type { AccountInfo, AuthRemote, GroupInfo, Remote } from '../sync/types';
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
  const again = useRef(false);
  /** O aviso em tempo real está conectado e confirmado pelo servidor. */
  const [live, setLive] = useState(false);
  const lastRunAt = useRef(0);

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
    if (!remote) return;
    // pedido durante uma rodada: não se perde, roda mais uma vez logo depois
    if (running.current) {
      again.current = true;
      return;
    }
    running.current = true;
    lastRunAt.current = Date.now();
    setSyncing(true);
    try {
      for (let i = 0; i < 3; i++) {
        again.current = false;
        const r = await runSync(repo, remote);
        if (r.skipped) return;
        if (r.authRequired) setSessionLost(true);
        setFailed(!r.ok); // offline de verdade o indicador mostra "Offline"; servidor fora do ar aparece como erro
        setError(r.ok ? null : r.network ? 'Sem conexão com o servidor. Os envios continuam na fila e serão tentados de novo.' : (r.error ?? null));
        if (r.sent + r.pulled + r.removed > 0) setVersion((v) => v + 1);
        if (!again.current || !r.ok) return; // falhou: quem tenta de novo é a agenda, não um laço
      }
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

  // ---- conta (login obrigatório na primeira abertura; depois vale offline) ----
  const [account, setAccount] = useState<LocalAccount | null>(null);
  const [accountLoaded, setAccountLoaded] = useState(false);
  const [sessionLost, setSessionLost] = useState(false);
  /** Voltou do link "esqueci a senha": mostra a tela de nova senha. */
  const [recovering, setRecovering] = useState(() => /type=recovery/.test(window.location.hash));

  // ao abrir: usa a conta guardada no aparelho; se não houver, tenta a sessão (ex.: voltou do link do e-mail)
  useEffect(() => {
    if (!enabled) return;
    let alive = true;
    (async () => {
      let acc = await repo.getAccount().catch(() => null);
      if (!acc && remote?.currentAccount) {
        try {
          const found = await remote.currentAccount();
          if (found) {
            acc = found;
            await repo.setAccount(found);
          }
        } catch {
          /* offline: segue para a tela de login */
        }
      }
      if (!alive) return;
      setAccount(acc);
      setAccountLoaded(true);
      if (acc) setUserId(acc.userId);
      if (window.location.hash) history.replaceState(null, '', window.location.pathname + window.location.search);
    })();
    return () => {
      alive = false;
    };
  }, [enabled, repo, remote]);

  const login = needsLogin({ configured: remote !== null, loaded: accountLoaded, account, sessionLost });

  // Automático e econômico:
  //  - tela visível e online: o servidor avisa em tempo real quando alguém registra algo e o app só então consulta
  //    (consulta incremental, quase vazia); sem polling de 15 s;
  //  - rede de segurança: uma consulta a cada 2 min (30 s se o aviso em tempo real não existir);
  //  - tela apagada ou app em segundo plano: conexão encerrada e nenhuma consulta (zero bateria e zero banco);
  //  - ao voltar para o app ou à internet: consulta na hora.
  const groupId = group?.id ?? null;
  useEffect(() => {
    if (!enabled || !remote || login || !groupId) return;
    const visible = () => document.visibilityState === 'visible';
    let unsubscribe: (() => void) | null = null;
    let bellTimer: number | undefined;

    // várias mudanças seguidas (ex.: duas partidas enviadas juntas) viram uma consulta só
    const bell = () => {
      window.clearTimeout(bellTimer);
      bellTimer = window.setTimeout(() => void run(), 800);
    };
    let isLive = false;
    const onStatus = (ok: boolean) => {
      isLive = ok;
      setLive(ok);
      if (ok) void run(); // acabou de conectar: pega o que passou enquanto não estava ouvindo
    };
    const listen = () => {
      if (!unsubscribe && remote.subscribe && navigator.onLine) unsubscribe = remote.subscribe(groupId, bell, onStatus);
    };
    const unlisten = () => {
      unsubscribe?.();
      unsubscribe = null;
      isLive = false;
      setLive(false);
    };
    const wake = () => {
      if (!visible()) return unlisten();
      listen();
      if (navigator.onLine) void run(); // pega o que aconteceu enquanto estava fora
    };
    // com o aviso ligado, uma conferência a cada 2 min; sem ele (queda, iPhone suspendendo a conexão etc.)
    // a cada 15 s: a consulta incremental é pequena e o app nunca fica "surdo"
    const safety = () => {
      if (!visible() || !navigator.onLine) return;
      const quiet = Date.now() - lastRunAt.current;
      if (!isLive || quiet >= 120_000) void run();
    };

    wake();
    const id = window.setInterval(safety, 15_000);
    document.addEventListener('visibilitychange', wake);
    window.addEventListener('focus', wake);
    window.addEventListener('online', wake);
    window.addEventListener('offline', unlisten);
    return () => {
      window.clearInterval(id);
      window.clearTimeout(bellTimer);
      unlisten();
      document.removeEventListener('visibilitychange', wake);
      window.removeEventListener('focus', wake);
      window.removeEventListener('online', wake);
      window.removeEventListener('offline', unlisten);
    };
  }, [enabled, remote, login, groupId, run]);

  /** Depois de entrar: guarda a conta, troca de dono se preciso e recupera o grupo. */
  const adopt = useCallback(
    async (acc: AccountInfo) => {
      const previous = await repo.getAccount().catch(() => null);
      if (previous && previous.userId !== acc.userId) await repo.leaveGroup(); // outra pessoa neste aparelho: não mistura os grupos
      await repo.setAccount(acc);
      setAccount(acc);
      setUserId(acc.userId);
      setSessionLost(false);
      setRecovering(false);
      if (!(await repo.getGroup()) && remote?.findMyGroup) {
        try {
          const g = await remote.findMyGroup();
          if (g) await repo.setGroup(g);
        } catch {
          /* sem grupo por enquanto: dá para entrar pelo código */
        }
      }
      await refresh();
      setVersion((v) => v + 1);
      void run();
    },
    [repo, remote, refresh, run],
  );

  /** Roda uma ação do servidor e traduz o erro. Devolve a mensagem, ou null se deu certo. */
  const guarded = useCallback(async (fn: (r: AuthRemote) => Promise<void>): Promise<string | null> => {
    if (!remote?.signIn || !remote.signUp || !remote.signOut || !remote.requestPasswordReset || !remote.setPassword) {
      return 'O recurso online não está configurado neste app.';
    }
    try {
      await fn(remote as AuthRemote);
      return null;
    } catch (e) {
      if (isNetworkError(e)) return 'Sem conexão com a internet. Para entrar pela primeira vez, conecte-se.';
      return e instanceof Error ? e.message : 'Não foi possível concluir.';
    }
  }, [remote]);

  const signIn = useCallback(
    (email: string, password: string) => guarded(async (r) => adopt(await r.signIn(normalizeEmail(email), password))),
    [guarded, adopt],
  );

  /** Devolve { error } ou { confirm: true } quando falta confirmar o e-mail. */
  const signUp = useCallback(
    async (email: string, password: string): Promise<{ error: string | null; confirm: boolean }> => {
      let confirm = false;
      const error = await guarded(async (r) => {
        const { account: acc } = await r.signUp(normalizeEmail(email), password);
        if (acc) await adopt(acc);
        else confirm = true;
      });
      return { error, confirm };
    },
    [guarded, adopt],
  );

  const resetPassword = useCallback((email: string) => guarded((r) => r.requestPasswordReset(normalizeEmail(email))), [guarded]);

  const setNewPassword = useCallback(
    (password: string) =>
      guarded(async (r) => {
        await r.setPassword(password);
        const acc = await r.currentAccount();
        if (acc) await adopt(acc);
        setRecovering(false);
      }),
    [guarded, adopt],
  );

  /** Define ou troca a senha de quem já está logado (não depende de e-mail). */
  const changePassword = useCallback((password: string) => guarded((r) => r.setPassword(password)), [guarded]);

  /** Sai da conta neste aparelho. Os dados continuam aqui, mas o que estava na fila de envio é descartado. */
  const signOut = useCallback(async (): Promise<string | null> => {
    try {
      await remote?.signOut?.();
    } catch {
      /* a sessão local é apagada de qualquer jeito abaixo */
    }
    await repo.leaveGroup();
    await repo.clearAccount();
    setAccount(null);
    setUserId(null);
    setSessionLost(false);
    setFailed(false);
    setError(null);
    await refresh();
    setVersion((v) => v + 1);
    return null;
  }, [remote, repo, refresh]);

  const view: SyncView = useMemo(() => ({ online, syncing, pending, failed }), [online, syncing, pending, failed]);

  return {
    configured: remote !== null,
    group,
    userId,
    pending,
    lastSync,
    error,
    view,
    live,
    version,
    refresh,
    run,
    createGroup,
    joinGroup,
    leave,
    account,
    needsLogin: login,
    recovering,
    signIn,
    signUp,
    resetPassword,
    setNewPassword,
    changePassword,
    signOut,
  };
}

export type SyncApi = ReturnType<typeof useSync>;
