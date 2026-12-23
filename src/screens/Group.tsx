import { useState } from 'react';
import { ConfirmDialog } from '../components/Modal';
import { AccountCard } from '../components/AccountCard';
import { SyncBadge } from '../components/SyncBadge';
import { formatDateTime } from '../domain/format';
import { formatGroupCode } from '../domain/groupCode';
import type { SyncApi } from '../hooks/useSync';

interface Props {
  sync: SyncApi;
  onBack: () => void;
}

/** Grupo online: criar, entrar por código, sincronizar e sair. */
export function Group({ sync, onBack }: Props) {
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [uploadNew, setUploadNew] = useState(true);
  const [uploadJoin, setUploadJoin] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirmLeave, setConfirmLeave] = useState(false);
  const [copied, setCopied] = useState(false);

  async function act(fn: () => Promise<string | null>) {
    setBusy(true);
    setError(null);
    setError(await fn());
    setBusy(false);
  }

  async function copy(text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      /* sem permissão: o código está na tela */
    }
  }

  return (
    <main className="page">
      <button className="btn" onClick={onBack}>
        ← Voltar
      </button>
      <h1 className="logo">Grupo online</h1>

      {!sync.configured && (
        <p className="info">
          O recurso online não está configurado neste app. O placar, o histórico e a classificação funcionam
          normalmente neste aparelho. Para ligar o grupo, veja “Online” no README.
        </p>
      )}

      {sync.configured && <AccountCard sync={sync} />}

      {sync.configured && sync.group && (
        <>
          <section className="card">
            <p className="group-name">{sync.group.name || 'Grupo sem nome'}</p>
            <p className="group-code" aria-label="Código do grupo">
              {formatGroupCode(sync.group.code)}
            </p>
            <button className="btn" onClick={() => void copy(formatGroupCode(sync.group?.code ?? ''))}>
              {copied ? 'Copiado!' : 'Copiar código'}
            </button>
            <p className="legend">Passe este código para quem vai jogar com você.</p>
          </section>

          <section className="card">
            <SyncBadge view={sync.view} />
            <p className="legend">
              {sync.lastSync ? `Última sincronização: ${formatDateTime(sync.lastSync)}` : 'Ainda não sincronizou.'}
            </p>
            <p className="legend">
              {sync.live
                ? 'Atualização em tempo real: ligada.'
                : sync.view.online
                  ? 'Atualização em tempo real: conectando… Enquanto isso o app confere a cada 15 s.'
                  : 'Sem internet: o app sincroniza quando ela voltar.'}
            </p>
            {sync.error && <p className="error">{sync.error}</p>}
            <button className="btn btn-primary btn-wide" disabled={sync.view.syncing} onClick={() => void sync.run()}>
              Sincronizar
            </button>
          </section>

          <button className="btn btn-danger btn-wide" onClick={() => setConfirmLeave(true)}>
            Sair do grupo
          </button>
        </>
      )}

      {sync.configured && !sync.group && (
        <>
          <p className="legend">
            O grupo compartilha jogadores, partidas e classificação. Tudo é salvo primeiro neste aparelho e enviado
            quando houver internet.
          </p>

          <section className="card">
            <h2 className="card-title">Criar grupo</h2>
            <label className="field">
              <span>Nome do grupo (opcional)</span>
              <input value={name} maxLength={40} onChange={(e) => setName(e.target.value)} />
            </label>
            <label className="check">
              <input type="checkbox" checked={uploadNew} onChange={(e) => setUploadNew(e.target.checked)} />
              Enviar as partidas já salvas neste aparelho
            </label>
            <button
              className="btn btn-primary btn-wide"
              disabled={busy}
              onClick={() => void act(() => sync.createGroup(name, uploadNew))}
            >
              Criar grupo
            </button>
          </section>

          <section className="card">
            <h2 className="card-title">Entrar com código</h2>
            <label className="field">
              <span>Código do grupo</span>
              <input
                value={code}
                maxLength={9}
                autoCapitalize="characters"
                autoComplete="off"
                placeholder="ABCD-EFGH"
                onChange={(e) => setCode(e.target.value)}
              />
            </label>
            <label className="check">
              <input type="checkbox" checked={uploadJoin} onChange={(e) => setUploadJoin(e.target.checked)} />
              Enviar as partidas já salvas neste aparelho
            </label>
            <button
              className="btn btn-primary btn-wide"
              disabled={busy}
              onClick={() => void act(() => sync.joinGroup(code, uploadJoin))}
            >
              Entrar no grupo
            </button>
          </section>

          {!sync.view.online && <p className="info">Você está offline. Conecte-se à internet para criar ou entrar num grupo.</p>}
          {error && <p className="error" role="alert">{error}</p>}
        </>
      )}

      {confirmLeave && (
        <ConfirmDialog
          title="Sair do grupo?"
          message="Este aparelho deixa de sincronizar. As partidas e jogadores já salvos continuam aqui. Envios que ainda estavam pendentes não serão feitos."
          confirmLabel="Sair do grupo"
          onCancel={() => setConfirmLeave(false)}
          onConfirm={() => {
            setConfirmLeave(false);
            void sync.leave();
          }}
        />
      )}
    </main>
  );
}
