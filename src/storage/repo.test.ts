import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { DEFAULT_COLORS } from '../domain/names';
import { buildRecord } from '../domain/record';
import { createMatch, scorePoint } from '../domain/session';
import { DEFAULT_CONFIG } from '../domain/types';
import { resolvePlayers } from '../domain/players';
import { createRepo } from './repo';

let n = 0;
const fresh = () => createRepo(`teste-${++n}`);
const match = (id: string) =>
  createMatch(
    { names: { A: ['Ana', 'Bia'], B: ['Caio', 'Davi'] }, colors: DEFAULT_COLORS, firstServer: 'B', config: DEFAULT_CONFIG },
    id,
    1000,
  );

describe('armazenamento', () => {
  it('guarda e devolve a partida em andamento (volta de onde parou)', async () => {
    const repo = fresh();
    expect(await repo.loadActive()).toBeNull();
    let m = match('m1');
    m = scorePoint(scorePoint(m, 'A', 1), 'B', 2);
    await repo.saveActive(m);
    const back = await repo.loadActive();
    expect(back?.rules.points).toEqual(['A', 'B']);
    expect(back?.rules.firstServer).toBe('B');
    await repo.clearActive();
    expect(await repo.loadActive()).toBeNull();
  });

  it('as gravações seguem a ordem dos pontos', async () => {
    const repo = fresh();
    let m = match('m1');
    const writes: Promise<void>[] = [];
    for (let i = 0; i < 5; i++) {
      m = scorePoint(m, 'A', i);
      m = { ...m, rules: { ...m.rules, confirmedSwitches: [] } };
      writes.push(repo.saveActive(m));
    }
    await Promise.all(writes);
    expect((await repo.loadActive())?.rules.points.length).toBe(5);
  });

  it('lembra configurações e corrige valores inválidos', async () => {
    const repo = fresh();
    expect(await repo.loadRemembered()).toBeNull();
    await repo.saveRemembered({ config: { ...DEFAULT_CONFIG, pointsToWin: 21 }, colors: { A: '#ff0000', B: '#00ff00' } });
    const r = await repo.loadRemembered();
    expect(r?.config.pointsToWin).toBe(21);
    expect(r?.colors.A).toBe('#ff0000');
  });

  it('salva a partida com jogadores e regrava o mesmo ID sem duplicar', async () => {
    const repo = fresh();
    const m = scorePoint(match('m1'), 'A', 5);
    const { ids, changed } = resolvePlayers([], m.names, (() => { let i = 0; return () => `p${++i}`; })(), 10);
    const rec = buildRecord(m, 'abandoned', 10, ids);
    await repo.saveMatch(rec, changed);
    await repo.saveMatch({ ...rec, endedAt: 20 }, changed);
    const list = await repo.listMatches();
    expect(list.length).toBe(1);
    expect(list[0]?.endedAt).toBe(20);
    expect((await repo.listPlayers()).length).toBe(4);
  });

  it('lista da mais recente para a mais antiga e exclui por ID', async () => {
    const repo = fresh();
    const m = match('x');
    const ids = { A: ['1', '2'], B: ['3', '4'] } as { A: [string, string]; B: [string, string] };
    for (const [id, end] of [['a', 10], ['b', 30], ['c', 20]] as const) {
      await repo.saveMatch({ ...buildRecord({ ...m, id }, 'abandoned', end, ids) }, []);
    }
    expect((await repo.listMatches()).map((r) => r.id)).toEqual(['b', 'c', 'a']);
    await repo.deleteMatch('c');
    expect((await repo.listMatches()).map((r) => r.id)).toEqual(['b', 'a']);
  });
});
