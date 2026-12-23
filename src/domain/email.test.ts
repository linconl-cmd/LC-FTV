import { describe, expect, it } from 'vitest';
import { isValidEmail, normalizeEmail } from './email';

describe('e-mail', () => {
  it('normaliza espaços e maiúsculas', () => {
    expect(normalizeEmail('  Ana@Exemplo.COM ')).toBe('ana@exemplo.com');
  });
  it('valida o formato', () => {
    expect(isValidEmail('ana@exemplo.com')).toBe(true);
    expect(isValidEmail(' ana@exemplo.com.br ')).toBe(true);
    expect(isValidEmail('ana@exemplo')).toBe(false);
    expect(isValidEmail('ana exemplo@x.com')).toBe(false);
    expect(isValidEmail('')).toBe(false);
  });
});
