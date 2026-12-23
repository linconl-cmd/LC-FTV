import { isValidEmail } from './email';

/** Conta guardada no aparelho depois do primeiro login (vale offline). */
export interface LocalAccount {
  userId: string;
  email: string;
}

export const MIN_PASSWORD = 8;
export const MAX_PASSWORD = 72;

export type LoginMode = 'signin' | 'signup' | 'forgot' | 'newPassword';

/** Confere os campos da tela de login. Devolve a mensagem de erro, ou null se está tudo certo. */
export function validateLogin(mode: LoginMode, email: string, password: string, confirm: string): string | null {
  if (mode !== 'newPassword' && !isValidEmail(email)) return 'Digite um e-mail válido.';
  if (mode === 'forgot') return null;
  if (password.length === 0) return 'Digite a senha.';
  if (mode === 'signin') return null;
  if (password.length < MIN_PASSWORD) return `A senha precisa ter pelo menos ${MIN_PASSWORD} caracteres.`;
  if (password.length > MAX_PASSWORD) return `A senha pode ter no máximo ${MAX_PASSWORD} caracteres.`;
  if (password !== confirm) return 'As senhas não são iguais.';
  return null;
}

/**
 * O app só pede login quando o online está configurado e este aparelho ainda não tem conta
 * (ou a sessão expirou). Depois do primeiro login, abrir e jogar offline não pede nada.
 */
export function needsLogin(p: { configured: boolean; loaded: boolean; account: LocalAccount | null; sessionLost: boolean }): boolean {
  if (!p.configured || !p.loaded) return false;
  return p.account === null || p.sessionLost;
}
