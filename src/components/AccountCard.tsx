import { useEffect, useState } from 'react';
import { isValidEmail } from '../domain/email';
import type { SyncApi } from '../hooks/useSync';

type Mode = 'idle' | 'link' | 'signin';

/**
 * Proteção opcional da conta por e-mail. Sem ela o app funciona igual; com ela
 * dá para recuperar as partidas ao trocar de aparelho ou limpar o navegador.
 * A confirmação é por link: ao tocar nele, o app abre e conclui sozinho.
 */
export function AccountCard({ sync, allowSignIn }: { sync: SyncApi; allowSignIn: boolean }) {
  const { account, loadAccount, accountNotice, clearAccountNotice } = sync;
  const [mode, setMode] = useState<Mode>('idle');
  const [email, setEmail] = useState('');
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void loadAccount();
  }, [loadAccount]);

  function reset() {
    setMode('idle');
    setSent(false);
    setError(null);
  }

  async function send() {
    setBusy(true);
    setError(null);
    clearAccountNotice();
    const msg = mode === 'link' ? await sync.linkEmail(email) : await sync.requestSignIn(email);
    setBusy(false);
    if (msg) setError(msg);
    else setSent(true);
  }

  async function check() {
    setBusy(true);
    await loadAccount();
    setBusy(false);
  }

  const protectedAccount = account && !account.isAnonymous && account.email;

  if (protectedAccount) {
    return (
      <section className="card">
        <h2 className="card-title">Conta protegida</h2>
        {accountNotice && <p className="info">{accountNotice}</p>}
        <p className="legend">
          Ligada a <strong>{account.email}</strong>. Em outro aparelho, use “Já tenho conta: entrar com e-mail” na tela do grupo para
          recuperar o acesso.
        </p>
      </section>
    );
  }

  return (
    <section className="card">
      <h2 className="card-title">Proteger minha conta</h2>
      {accountNotice && <p className="info">{accountNotice}</p>}

      {mode === 'idle' && (
        <>
          <p className="legend">
            Opcional. Hoje sua conta existe só neste aparelho: se você limpar os dados do navegador ou trocar de celular,
            perde o acesso às partidas que registrou. Ligando um e-mail, você consegue recuperar.
          </p>
          {account?.pendingEmail && (
            <p className="info">Falta confirmar {account.pendingEmail}. Abra o link que enviamos ou peça outro.</p>
          )}
          <button className="btn btn-primary btn-wide" disabled={!sync.view.online} onClick={() => setMode('link')}>
            Proteger com e-mail
          </button>
          {allowSignIn && (
            <button className="btn btn-wide" disabled={!sync.view.online} onClick={() => setMode('signin')}>
              Já tenho conta: entrar com e-mail
            </button>
          )}
          {!sync.view.online && <p className="legend">Conecte-se à internet para usar este recurso.</p>}
        </>
      )}

      {mode !== 'idle' && (
        <>
          <label className="field">
            <span>Seu e-mail</span>
            <input
              type="email"
              inputMode="email"
              autoComplete="email"
              value={email}
              disabled={sent}
              onChange={(e) => setEmail(e.target.value)}
            />
          </label>
          {!sent && (
            <button className="btn btn-primary btn-wide" disabled={busy || !isValidEmail(email)} onClick={() => void send()}>
              Enviar link
            </button>
          )}
          {sent && (
            <>
              <p className="legend">
                Enviamos um e-mail para {email.trim()}. Abra o link que veio nele (olhe também o spam). Depois toque em
                “Já confirmei”.
              </p>
              <button className="btn btn-primary btn-wide" disabled={busy} onClick={() => void check()}>
                Já confirmei
              </button>
            </>
          )}
          <button className="btn btn-wide" disabled={busy} onClick={reset}>
            {sent ? 'Fechar' : 'Cancelar'}
          </button>
        </>
      )}
      {error && (
        <p className="error" role="alert">
          {error}
        </p>
      )}
    </section>
  );
}
