import { useCallback, useEffect, useMemo, useState } from 'react';
import { ConfirmDialog } from './components/Modal';
import { derive } from './domain/match';
import { DEFAULT_COLORS } from './domain/names';
import { canonicalNames, resolvePlayers, suggestionNames, type Player } from './domain/players';
import { buildRecord } from './domain/record';
import { createMatch, undoPoint, type Match, type NewMatchInput } from './domain/session';
import type { TeamNames } from './domain/speech';
import { DEFAULT_CONFIG } from './domain/types';
import { GameOver } from './screens/GameOver';
import { History } from './screens/History';
import { Standings } from './screens/Standings';
import { Group } from './screens/Group';
import { Login } from './screens/Login';
import { useSync } from './hooks/useSync';
import { ONLINE_CONFIGURED } from './sync/config';
import { createSupabaseRemote } from './sync/supabaseRemote';
import { NewMatch, type Remembered } from './screens/NewMatch';
import { Scoreboard } from './screens/Scoreboard';
import { createRepo } from './storage/repo';
import { stopSpeaking } from './services/speech';
import { initUpdater, installUpdate } from './services/updater';
import { canInstallUpdate, shouldConfirmLeave } from './domain/update';
import './styles/app.css';

const repo = createRepo();
/** Sem URL e chave do Supabase, o online fica desligado e o app segue local. */
const remote = ONLINE_CONFIGURED ? createSupabaseRemote() : null;

const newId = (): string =>
  typeof crypto !== 'undefined' && 'randomUUID' in crypto
    ? crypto.randomUUID()
    : `${Date.now()}-${Math.random().toString(16).slice(2)}`;

const warn = (e: unknown) => console.warn('[LC-FTV] falha ao salvar', e);

type Screen = 'new' | 'score' | 'history' | 'standings' | 'group';

export function App() {
  const [ready, setReady] = useState(false);
  const [screen, setScreen] = useState<Screen>('new');
  /** Tela para onde Histórico e Classificação voltam. */
  const [from, setFrom] = useState<Screen>('new');
  const [match, setMatch] = useState<Match | null>(null);
  const [remembered, setRemembered] = useState<Remembered>({
    config: DEFAULT_CONFIG,
    colors: { ...DEFAULT_COLORS },
  });
  const [players, setPlayers] = useState<Player[]>([]);
  const [pending, setPending] = useState<NewMatchInput | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [updateWaiting, setUpdateWaiting] = useState(false);
  const sync = useSync(repo, remote, ready);
  const [online, setOnline] = useState(() => navigator.onLine);

  // Ao abrir: volta direto para a partida em andamento, se houver.
  useEffect(() => {
    let alive = true;
    (async () => {
      const [active, rem, pl] = await Promise.all([
        repo.loadActive().catch(() => null),
        repo.loadRemembered().catch(() => null),
        repo.listPlayers().catch(() => []),
      ]);
      if (!alive) return;
      if (rem) setRemembered(rem);
      setPlayers(pl);
      if (active) {
        setMatch(active);
        setScreen('score');
      }
      setReady(true);
    })();
    return () => {
      alive = false;
    };
  }, []);

  useEffect(() => initUpdater(() => setUpdateWaiting(true)), []);

  // chegou algo do grupo: atualiza as sugestões de nomes
  useEffect(() => {
    if (sync.version === 0) return;
    repo.listPlayers().then(setPlayers).catch(() => undefined);
  }, [sync.version]);

  useEffect(() => {
    const on = () => setOnline(true);
    const off = () => setOnline(false);
    window.addEventListener('online', on);
    window.addEventListener('offline', off);
    return () => {
      window.removeEventListener('online', on);
      window.removeEventListener('offline', off);
    };
  }, []);

  const inProgress = match !== null && !derive(match.rules).finished;

  // Durante a partida, pede confirmação ao tentar sair ou recarregar a página.
  useEffect(() => {
    if (!shouldConfirmLeave(inProgress)) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [inProgress]);

  const open = (s: Screen) => {
    setFrom(screen);
    setScreen(s);
  };

  const suggestions = useMemo(() => suggestionNames(players), [players]);

  /** Atualiza a tela e salva a partida a cada mudança (a cada ponto). */
  const change = useCallback((m: Match) => {
    setMatch(m);
    repo.saveActive(m).catch(warn);
  }, []);

  /** Guarda a partida no histórico. Partidas sem pontos não são guardadas. */
  async function archive(m: Match): Promise<boolean> {
    if (m.rules.points.length === 0) return true;
    try {
      const now = Date.now();
      const known = await repo.listPlayers();
      const { ids, changed } = resolvePlayers(known, m.names, newId, now);
      const status = derive(m.rules).finished ? 'finished' : 'abandoned';
      await repo.saveMatch(
        buildRecord(m, status, now, ids, { groupId: sync.group?.id ?? null, createdBy: sync.userId }),
        changed,
      );
      setPlayers(await repo.listPlayers());
      void sync.refresh().then(() => sync.run()); // envia na hora; sem internet, fica na fila
      return true;
    } catch (e) {
      warn(e);
      setNotice('Não foi possível guardar a partida no histórico. Ela continua salva como em andamento.');
      return false;
    }
  }

  async function begin(input: NewMatchInput) {
    if (match && !(await archive(match))) return;
    const m = createMatch({ ...input, names: canonicalNames(players, input.names) }, newId(), Date.now());
    const rem = { config: input.config, colors: input.colors };
    setRemembered(rem);
    repo.saveRemembered(rem).catch(warn);
    setPending(null);
    change(m);
    setScreen('score');
  }

  async function endMatch() {
    stopSpeaking();
    if (match && !(await archive(match))) return;
    setMatch(null);
    repo.clearActive().catch(warn);
    setScreen('new');
  }

  async function rematch() {
    if (!match) return;
    if (!(await archive(match))) return;
    const { rules } = match;
    const m = createMatch(
      { names: match.names, colors: match.colors, firstServer: rules.firstServer, config: rules.config },
      newId(),
      Date.now(),
    );
    change(m);
  }

  if (!ready) {
    return (
      <main className="page">
        <h1 className="logo">LC-FTV</h1>
      </main>
    );
  }

  // Primeira abertura (ou sessão expirada): só o login. Depois dele o app abre direto e funciona offline.
  if (sync.needsLogin) return <Login sync={sync} online={online} />;

  const finished = match !== null && !inProgress;
  // Qualquer partida ainda não guardada (inclusive o fim de jogo) bloqueia a atualização.
  const showUpdate = canInstallUpdate({ updateWaiting, matchActive: match !== null, online });
  const canonicalize = (n: TeamNames) => canonicalNames(players, n);

  let body;
  if (screen === 'history') {
    body = (
      <History
        repo={repo}
        userId={sync.userId}
        refreshKey={sync.version}
        onChanged={() => void sync.refresh().then(() => sync.run())} // exclusão vai ao servidor na hora; sem internet, fica na fila
        onBack={() => setScreen(from)}
      />
    );
  } else if (screen === 'standings') {
    body = <Standings repo={repo} refreshKey={sync.version} onBack={() => setScreen(from)} />;
  } else if (screen === 'group') {
    body = <Group sync={sync} onBack={() => setScreen(from)} />;
  } else if (screen === 'score' && match && finished) {
    body = (
      <GameOver
        match={match}
        onUndo={() => change(undoPoint(match))}
        onRematch={() => void rematch()}
        onNew={() => void endMatch()}
        onHistory={() => open('history')}
      />
    );
  } else if (screen === 'score' && match) {
    body = (
      <Scoreboard
        match={match}
        suggestions={suggestions}
        canonicalize={canonicalize}
        onChange={change}
        onEnd={() => void endMatch()}
        onHome={() => setScreen('new')}
      />
    );
  } else {
    body = (
      <>
        <NewMatch
          initial={remembered}
          suggestions={suggestions}
          canContinue={match !== null && !finished}
          onContinue={() => setScreen('score')}
          onHistory={() => open('history')}
          onStandings={() => open('standings')}
          onGroup={() => open('group')}
          syncView={sync.group ? sync.view : null}
          onStart={(input) => (match && !finished ? setPending(input) : void begin(input))}
        />
        {pending && (
          <ConfirmDialog
            title="Substituir partida?"
            message="Há uma partida em andamento. Começar outra a encerra e guarda no histórico como encerrada antes do fim."
            confirmLabel="Começar nova"
            onCancel={() => setPending(null)}
            onConfirm={() => void begin(pending)}
          />
        )}
      </>
    );
  }

  return (
    <>
      {body}
      {showUpdate && (
        <div className="update-banner" role="status">
          <span>Nova versão disponível.</span>
          <button className="btn btn-primary" onClick={installUpdate}>
            Atualizar agora
          </button>
        </div>
      )}
      {notice && (
        <div className="notice" role="alert" onClick={() => setNotice(null)}>
          {notice} (toque para fechar)
        </div>
      )}
    </>
  );
}
