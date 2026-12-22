import { useEffect, useState } from 'react';
import { isValidEmail, isValidOtp } from '../domain/email';
import type { SyncApi } from '../hooks/useSync';

type Mode = 'idle' | 'link' | 'signin';

/**
 * Proteção opcional da conta por e-mail. Sem ela o app funciona igual; com ela
 * dá para recuperar as partidas ao trocar de aparelho ou limpar o navegador.
 */
export function AccountCard({ sync, allowSignIn }: { sync: SyncApi; allowSignIn: boolean }) {
  const { account, loadAccount } = sync;
  const [mode, setMode] = useState<Mode>('idle');
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);

  useEffect(() => {
    void loadAccount();
  }, [loadAccount]);

  function reset() {
    setMode('idle');
    setSent(false);
    setCode('');
    setError(null);
  }

  async function send() {
    setBusy(true);
    setError(null);
    const msg = mode === 'link' ? await sync.linkEmail(email) : await sync.requestSignIn(email);
    setBusy(false);
    if (msg) setError(msg);
    else setSent(true);
  }

  async function confirm() {
    setBusy(true);
    setError(null);
    const msg = await sync.verifyCode(email, code, mode === 'link' ? 'link' : 'signin');
    setBusy(false);
    if (msg) {
      setError(msg);
      return;
    }
    setDone(mode === 'link' ? 'Conta protegida! Suas partidas agora estão ligadas a este e-mail.' : 'Você entrou na sua conta.');
    reset();
  }

  if (account && !account.isAnonymous && account.email) {
    return (
      <section className="card">
        <h2 className="card-title">Conta protegida</h2>
        <p className="legend">
          Ligada a <strong>{account.email}</strong>. Em outro aparelho, use “Entrar com e-mail” para recuperar o acesso.
        </p>
        {done && <p className="info">{done}</p>}
      </section>
    );
  }

  return (
    <section className="card">
      <h2 className="card-title">Proteger minha conta</h2>
      {mode === 'idle' && (
        <>
          <p className="legend">
            Opcional. Hoje sua conta existe só neste aparelho: se você limpar os dados do navegador ou trocar de celular,
            perde o acesso às partidas que registrou. Ligando um e-mail, você consegue recuperar.
          </p>
          {account?.pendingEmail && (
            <p className="info">Falta confirmar {account.pendingEmail}. Toque em “Proteger” e peça um novo código.</p>
          )}
          {done && <p className="info">{done}</p>}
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
              Enviar código
            </button>
          )}
          {sent && (
            <>
              <p className="legend">Enviamos um e-mail para {email.trim()}. Digite o código de números que veio nele.</p>
              <label className="field">
                <span>Código do e-mail</span>
                <input
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  maxLength={10}
                  value={code}
                  onChange={(e) => setCode(e.target.value)}
                />
              </label>
              <button className="btn btn-primary btn-wide" disabled={busy || !isValidOtp(code)} onClick={() => void confirm()}>
                Confirmar
              </button>
            </>
          )}
          <button className="btn btn-wide" disabled={busy} onClick={reset}>
            Cancelar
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
