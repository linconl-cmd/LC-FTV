import { describe, expect, it } from 'vitest';
import { isValidEmail, isValidOtp, normalizeEmail, normalizeOtp } from './email';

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
  it('aceita o código com espaços ou traço', () => {
    expect(normalizeOtp('123 456')).toBe('123456');
    expect(isValidOtp('123-456')).toBe(true);
    expect(isValidOtp('12345')).toBe(false);
    expect(isValidOtp('abcdef')).toBe(false);
  });
});
