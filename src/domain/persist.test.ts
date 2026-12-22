import { describe, expect, it } from 'vitest';
import { formatDuration } from './format';
import { DEFAULT_COLORS } from './names';
import { canonicalName, resolvePlayers, suggestionNames, type Player } from './players';
import { buildRecord, recentMatches, recordDuration, recordScore, recordWinner } from './record';
import { createMatch, sanitizeMatch, scorePoint, undoPoint } from './session';
import { DEFAULT_CONFIG } from './types';
import { mix } from './testUtils';

const names = { A: ['Ana', 'Bia'], B: ['Caio', 'Davi'] } as const;
const make = (id = 'm1') =>
  createMatch(
    { names: { A: [...names.A], B: [...names.B] }, colors: DEFAULT_COLORS, firstServer: 'A', config: DEFAULT_CONFIG },
    id,
    1000,
  );

function finished() {
  let m = make();
  for (const t of mix(18, 16)) {
    // evita o alerta de virada confirmando-o implicitamente: aplica direto nas regras
    m = { ...m, rules: { ...m.rules, points: [...m.rules.points, t] } };
  }
  return { ...m, endedAt: 61_000 };
}

describe('jogadores com ID', () => {
  const mk = (id: string, name: string, key: string): Player => ({ id, name, nameKey: key, createdAt: 1, lastUsedAt: 1 });

  it('"João" e "joao" são a mesma pessoa', () => {
    const players = [mk('p1', 'João', 'joao')];
    expect(canonicalName(players, 'joao ')).toBe('João');
    const r = resolvePlayers(players, { A: ['joao', 'Bia'], B: ['JOÃO', 'Davi'] }, () => 'novo', 5);
    expect(r.ids.A[0]).toBe('p1');
    expect(r.ids.B[0]).toBe('p1');
  });

  it('cria jogadores novos com ID e reaproveita o mesmo ID para o mesmo nome', () => {
    let n = 0;
    const r = resolvePlayers([], { A: ['Ana', 'Bia'], B: ['ana', 'Davi'] }, () => `id${++n}`, 5);
    expect(r.ids.A[0]).toBe(r.ids.B[0]);
    expect(r.changed.map((p) => p.name).sort()).toEqual(['Ana', 'Bia', 'Davi']);
  });

  it('sugere do mais recente para o mais antigo', () => {
    const a = { ...mk('1', 'Ana', 'ana'), lastUsedAt: 1 };
    const b = { ...mk('2', 'Bia', 'bia'), lastUsedAt: 9 };
    expect(suggestionNames([a, b])).toEqual(['Bia', 'Ana']);
  });
});

describe('registro da partida', () => {
  const ids: { A: [string, string]; B: [string, string] } = { A: ['1', '2'], B: ['3', '4'] };

  it('guarda a lista de pontos e calcula placar, vencedor e duração', () => {
    const r = buildRecord(finished(), 'finished', 99_999, ids);
    expect(recordScore(r)).toEqual({ A: 18, B: 16 });
    expect(recordWinner(r)).toBe('A');
    expect(recordDuration(r)).toBe(60_000);
    expect(r.points.length).toBe(34);
  });

  it('partida encerrada antes do fim não tem vencedor', () => {
    const m = scorePoint(make(), 'A', 5000);
    const r = buildRecord(m, 'abandoned', 7000, ids);
    expect(recordWinner(r)).toBeNull();
    expect(r.endedAt).toBe(7000);
  });

  it('o histórico mostra só as 50 mais recentes, da mais nova para a mais antiga', () => {
    const recs = Array.from({ length: 60 }, (_, i) => ({ ...buildRecord(finished(), 'finished', 0, ids), id: `m${i}`, endedAt: i }));
    const r = recentMatches(recs);
    expect(r.length).toBe(50);
    expect(r[0]?.id).toBe('m59');
    expect(r[49]?.id).toBe('m10');
  });

  it('endedAt acompanha o fim do jogo e volta a null ao desfazer', () => {
    let m = make();
    m = { ...m, rules: { ...m.rules, points: mix(18, 16).slice(0, -1) } };
    m = scorePoint(m, 'A', 4242);
    expect(m.endedAt).toBe(4242);
    expect(undoPoint(m).endedAt).toBeNull();
  });
});

describe('ler partida salva', () => {
  it('aceita uma partida válida', () => {
    const m = sanitizeMatch(JSON.parse(JSON.stringify(scorePoint(make(), 'B'))));
    expect(m?.rules.points).toEqual(['B']);
  });

  it('rejeita dados corrompidos', () => {
    expect(sanitizeMatch(null)).toBeNull();
    expect(sanitizeMatch({})).toBeNull();
    const bad = JSON.parse(JSON.stringify(make()));
    bad.rules.points = ['A', 'X'];
    expect(sanitizeMatch(bad)).toBeNull();
  });

  it('descarta viradas fora do intervalo e corrige a configuração', () => {
    const raw = JSON.parse(JSON.stringify(make()));
    raw.rules.confirmedSwitches = [6, 3.5, -1];
    raw.rules.config.pointsToWin = -5;
    const m = sanitizeMatch(raw);
    expect(m?.rules.confirmedSwitches).toEqual([]);
    expect(m?.rules.config.pointsToWin).toBe(18);
  });
});

describe('duração', () => {
  it('formata', () => {
    expect(formatDuration(45_000)).toBe('45 s');
    expect(formatDuration(12 * 60_000)).toBe('12 min');
    expect(formatDuration(65 * 60_000)).toBe('1 h 05 min');
  });
});
