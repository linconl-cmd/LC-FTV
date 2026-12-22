import { describe, expect, it } from 'vitest';
import { formatGroupCode, isValidGroupCode, normalizeGroupCode } from './groupCode';
import { DEFAULT_COLORS } from './names';
import { sanitizeRecord, type MatchRecord } from './record';
import { canDeleteRecord, remapRecord, syncLabel } from './sync';
import { DEFAULT_CONFIG } from './types';

const rec = (over: Partial<MatchRecord> = {}): MatchRecord => ({
  id: 'm1',
  status: 'finished',
  startedAt: 1,
  endedAt: 2,
  names: { A: ['Ana', 'Bia'], B: ['Caio', 'Davi'] },
  players: { A: ['p1', 'p2'], B: ['p3', 'p4'] },
  colors: DEFAULT_COLORS,
  firstServer: 'A',
  config: DEFAULT_CONFIG,
  points: ['A', 'B'],
  confirmedSwitches: [],
  ...over,
});

describe('código do grupo', () => {
  it('normaliza e formata', () => {
    expect(normalizeGroupCode(' abcd-efgh ')).toBe('ABCDEFGH');
    expect(formatGroupCode('abcdefgh')).toBe('ABCD-EFGH');
  });
  it('valida tamanho e alfabeto', () => {
    expect(isValidGroupCode('ABCD-EFGH')).toBe(true);
    expect(isValidGroupCode('abcd efgh')).toBe(true);
    expect(isValidGroupCode('ABCD-EFG')).toBe(false);
    expect(isValidGroupCode('ABCD-EFG0')).toBe(false); // 0 não existe no alfabeto
    expect(isValidGroupCode('ABCD-EFGI')).toBe(false);
  });
});

describe('remapear jogadores', () => {
  it('troca só os IDs informados', () => {
    const r = remapRecord(rec(), new Map([['p2', 'X'], ['p3', 'Y']]));
    expect(r.players).toEqual({ A: ['p1', 'X'], B: ['Y', 'p4'] });
  });
  it('sem mudança, devolve o mesmo objeto', () => {
    const r = rec();
    expect(remapRecord(r, new Map([['zz', 'x']]))).toBe(r);
  });
});

describe('quem pode excluir', () => {
  it('partida só deste aparelho ou ainda não enviada: sim', () => {
    expect(canDeleteRecord(rec(), 'u1')).toBe(true);
    expect(canDeleteRecord(rec({ groupId: 'g', createdBy: null }), 'u1')).toBe(true);
  });
  it('partida do grupo: só quem registrou', () => {
    expect(canDeleteRecord(rec({ groupId: 'g', createdBy: 'u1' }), 'u1')).toBe(true);
    expect(canDeleteRecord(rec({ groupId: 'g', createdBy: 'u2' }), 'u1')).toBe(false);
    expect(canDeleteRecord(rec({ groupId: 'g', createdBy: 'u2' }), null)).toBe(false);
  });
});

describe('validar partida do servidor', () => {
  it('aceita uma partida válida e ignora groupId/createdBy do conteúdo', () => {
    const out = sanitizeRecord({ ...rec(), groupId: 'hack', createdBy: 'hack' });
    expect(out?.id).toBe('m1');
    expect(out?.groupId).toBeUndefined();
    expect(out?.createdBy).toBeUndefined();
  });
  it('rejeita dados inválidos', () => {
    expect(sanitizeRecord(null)).toBeNull();
    expect(sanitizeRecord({ ...rec(), points: ['A', 'Z'] })).toBeNull();
    expect(sanitizeRecord({ ...rec(), status: 'x' })).toBeNull();
    expect(sanitizeRecord({ ...rec(), players: { A: ['p1'], B: ['p3', 'p4'] } })).toBeNull();
  });
  it('corrige nomes longos e configuração', () => {
    const out = sanitizeRecord({
      ...rec({ names: { A: ['  Maria Aparecida Souza ', 'Bia'], B: ['Caio', 'Davi'] } }),
      config: { pointsToWin: -1 },
    });
    expect(out?.names.A[0]).toBe('Maria Aparecida');
    expect(out?.config.pointsToWin).toBe(18);
  });
});

describe('indicador de status', () => {
  const base = { online: true, syncing: false, pending: 0, failed: false };
  it('Offline', () => {
    expect(syncLabel({ ...base, online: false })).toEqual({ kind: 'offline', text: 'Offline' });
    expect(syncLabel({ ...base, online: false, pending: 2 }).text).toBe('Offline · Pendente: 2 partidas');
  });
  it('Pendente: X partidas', () => {
    expect(syncLabel({ ...base, pending: 1 }).text).toBe('Pendente: 1 partida');
    expect(syncLabel({ ...base, pending: 3 }).text).toBe('Pendente: 3 partidas');
  });
  it('Sincronizado', () => {
    expect(syncLabel(base)).toEqual({ kind: 'synced', text: 'Sincronizado' });
  });
  it('sincronizando e erro', () => {
    expect(syncLabel({ ...base, syncing: true, pending: 2 }).kind).toBe('syncing');
    expect(syncLabel({ ...base, failed: true, pending: 1 }).kind).toBe('error');
  });
});
