import { describe, expect, it } from 'vitest';
import { needsLogin, validateLogin } from './auth';

const acc = { userId: 'u1', email: 'a@b.com' };

describe('validateLogin', () => {
  it('entrar: pede e-mail válido e senha', () => {
    expect(validateLogin('signin', 'ana', 'x', '')).toMatch(/e-mail/);
    expect(validateLogin('signin', 'a@b.com', '', '')).toMatch(/senha/);
    expect(validateLogin('signin', 'a@b.com', 'x', '')).toBeNull();
  });
  it('criar conta: senha forte o bastante e confirmada', () => {
    expect(validateLogin('signup', 'a@b.com', 'curta', 'curta')).toMatch(/pelo menos 8/);
    expect(validateLogin('signup', 'a@b.com', 'senha-boa-1', 'outra-coisa')).toMatch(/não são iguais/);
    expect(validateLogin('signup', 'a@b.com', 'senha-boa-1', 'senha-boa-1')).toBeNull();
  });
  it('esqueci a senha: só o e-mail', () => {
    expect(validateLogin('forgot', 'a@b.com', '', '')).toBeNull();
    expect(validateLogin('forgot', '', '', '')).toMatch(/e-mail/);
  });
  it('nova senha: não pede e-mail', () => {
    expect(validateLogin('newPassword', '', 'senha-boa-1', 'senha-boa-1')).toBeNull();
    expect(validateLogin('newPassword', '', 'curta', 'curta')).toMatch(/pelo menos 8/);
  });
});

describe('needsLogin', () => {
  const base = { configured: true, loaded: true, account: null, sessionLost: false };
  it('pede login na primeira abertura', () => {
    expect(needsLogin(base)).toBe(true);
  });
  it('não pede enquanto ainda carrega nem sem online configurado', () => {
    expect(needsLogin({ ...base, loaded: false })).toBe(false);
    expect(needsLogin({ ...base, configured: false })).toBe(false);
  });
  it('depois do primeiro login abre direto, mesmo offline', () => {
    expect(needsLogin({ ...base, account: acc })).toBe(false);
  });
  it('pede de novo se o servidor disser que a sessão expirou', () => {
    expect(needsLogin({ ...base, account: acc, sessionLost: true })).toBe(true);
  });
});
