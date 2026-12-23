import { useState } from 'react';
import { MAX_PASSWORD, validateLogin } from '../domain/auth';
import type { SyncApi } from '../hooks/useSync';
import { ConfirmDialog } from './Modal';

/** Mostra quem está logado e deixa sair da conta neste aparelho. */
export function AccountCard({ sync }: { sync: SyncApi }) {
  const [confirming, setConfirming] = useState(false);
  const [editing, setEditing] = useState(false);
  const [password, setPassword] = useState('');
  const [again, setAgain] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  if (!sync.account) return null;

  async function savePassword(e: React.FormEvent) {
    e.preventDefault();
    const invalid = validateLogin('newPassword', '', password, again);
    if (invalid) return setError(invalid);
    setBusy(true);
    setError(null);
    const msg = await sync.changePassword(password);
    setBusy(false);
    if (msg) return setError(msg);
    setSaved(true);
    setEditing(false);
    setPassword('');
    setAgain('');
  }

  const warning =
    sync.pending > 0
      ? `Atenção: ${sync.pending} ${sync.pending === 1 ? 'partida ainda não foi enviada' : 'partidas ainda não foram enviadas'} e o envio será descartado. Conecte-se e sincronize antes de sair.`
      : 'As partidas já salvas continuam neste aparelho, mas ele deixa de sincronizar até você entrar de novo.';

  return (
    <section className="card">
      <h2 className="card-title">Conta</h2>
      <p className="legend">
        Você está logado como <strong>{sync.account.email}</strong>.
      </p>
      {saved && <p className="info">Senha salva. Use este e-mail e esta senha para entrar em outro aparelho.</p>}
      {!editing && (
        <button
          className="btn btn-wide"
          disabled={!sync.view.online}
          onClick={() => {
            setEditing(true);
            setSaved(false);
          }}
        >
          Definir ou trocar a senha
        </button>
      )}
      {editing && (
        <form onSubmit={(e) => void savePassword(e)} noValidate>
          <label className="field">
            <span>Nova senha (mínimo 8 caracteres)</span>
            <input type="password" autoComplete="new-password" maxLength={MAX_PASSWORD} value={password} onChange={(e) => setPassword(e.target.value)} />
          </label>
          <label className="field">
            <span>Repita a senha</span>
            <input type="password" autoComplete="new-password" maxLength={MAX_PASSWORD} value={again} onChange={(e) => setAgain(e.target.value)} />
          </label>
          {error && <p className="error" role="alert">{error}</p>}
          <button className="btn btn-primary btn-wide" type="submit" disabled={busy}>
            {busy ? 'Salvando…' : 'Salvar senha'}
          </button>
          <button className="btn btn-wide" type="button" disabled={busy} onClick={() => { setEditing(false); setError(null); }}>
            Cancelar
          </button>
        </form>
      )}
      {!sync.view.online && <p className="legend">Conecte-se à internet para trocar a senha.</p>}
      <button className="btn btn-wide" onClick={() => setConfirming(true)}>
        Sair da conta
      </button>
      {confirming && (
        <ConfirmDialog
          title="Sair da conta?"
          message={warning}
          confirmLabel="Sair da conta"
          onCancel={() => setConfirming(false)}
          onConfirm={() => {
            setConfirming(false);
            void sync.signOut();
          }}
        />
      )}
    </section>
  );
}
