import { useState } from 'react';
import { MAX_PASSWORD, validateLogin, type LoginMode } from '../domain/auth';
import type { SyncApi } from '../hooks/useSync';

const TITLES: Record<LoginMode, string> = {
  signin: 'Entrar',
  signup: 'Criar conta',
  forgot: 'Esqueci a senha',
  newPassword: 'Nova senha',
};

/**
 * Tela de entrada: aparece só na primeira abertura (ou se a sessão expirar).
 * Depois do primeiro login o app abre direto, funciona offline e sincroniza quando voltar a internet.
 */
export function Login({ sync, online }: { sync: SyncApi; online: boolean }) {
  const [mode, setMode] = useState<LoginMode>(sync.recovering ? 'newPassword' : 'signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  function go(next: LoginMode) {
    setMode(next);
    setError(null);
    setInfo(null);
    setPassword('');
    setConfirm('');
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const invalid = validateLogin(mode, email, password, confirm);
    if (invalid) {
      setError(invalid);
      return;
    }
    setBusy(true);
    setError(null);
    setInfo(null);
    if (mode === 'signin') {
      setError(await sync.signIn(email, password));
    } else if (mode === 'signup') {
      const r = await sync.signUp(email, password);
      setError(r.error);
      if (r.confirm) {
        setInfo(`Enviamos um link de confirmação para ${email.trim()}. Abra o link e volte aqui para entrar.`);
        setMode('signin');
        setPassword('');
        setConfirm('');
      }
    } else if (mode === 'forgot') {
      const msg = await sync.resetPassword(email);
      setError(msg);
      if (!msg) setInfo(`Se existir uma conta com ${email.trim()}, enviamos um link para criar uma senha nova.`);
    } else {
      setError(await sync.setNewPassword(password));
    }
    setBusy(false);
  }

  const showEmail = mode !== 'newPassword';
  const showPassword = mode !== 'forgot';
  const showConfirm = mode === 'signup' || mode === 'newPassword';

  return (
    <main className="page">
      <h1 className="logo">LC-FTV</h1>
      <p className="subtitle">Placar de futevôlei</p>

      <form className="card" onSubmit={(e) => void submit(e)} noValidate>
        <h2 className="card-title">{TITLES[mode]}</h2>
        {mode === 'signin' && (
          <p className="legend">
            Entre uma vez. Depois disso o app abre direto, funciona sem internet e sincroniza quando a conexão voltar.
          </p>
        )}
        {mode === 'newPassword' && <p className="legend">Escolha a nova senha da sua conta.</p>}

        {showEmail && (
          <label className="field">
            <span>E-mail</span>
            <input
              type="email"
              inputMode="email"
              autoComplete="username"
              autoCapitalize="none"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
            />
          </label>
        )}
        {showPassword && (
          <label className="field">
            <span>{mode === 'newPassword' ? 'Nova senha' : 'Senha'}</span>
            <input
              type="password"
              autoComplete={mode === 'signin' ? 'current-password' : 'new-password'}
              maxLength={MAX_PASSWORD}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
          </label>
        )}
        {showConfirm && (
          <label className="field">
            <span>Repita a senha</span>
            <input
              type="password"
              autoComplete="new-password"
              maxLength={MAX_PASSWORD}
              value={confirm}
              onChange={(e) => setConfirm(e.target.value)}
            />
          </label>
        )}

        {!online && (
          <p className="info">Você está sem internet. Para entrar pela primeira vez é preciso estar conectado.</p>
        )}
        {info && <p className="info">{info}</p>}
        {error && (
          <p className="error" role="alert">
            {error}
          </p>
        )}

        <button className="btn btn-primary btn-wide" type="submit" disabled={busy}>
          {busy ? 'Aguarde…' : mode === 'forgot' ? 'Enviar link' : TITLES[mode]}
        </button>

        {mode === 'signin' && (
          <>
            <button className="btn btn-wide" type="button" onClick={() => go('signup')}>
              Criar conta
            </button>
            <button className="btn btn-wide" type="button" onClick={() => go('forgot')}>
              Esqueci a senha
            </button>
          </>
        )}
        {(mode === 'signup' || mode === 'forgot') && (
          <button className="btn btn-wide" type="button" onClick={() => go('signin')}>
            Voltar para entrar
          </button>
        )}
      </form>
    </main>
  );
}
