import { describe, expect, it } from 'vitest';
import { addPoint, derive, undo } from './match';
import { confirmSwitch, getPendingSwitch } from './sideSwitch';
import { mix, state } from './testUtils';
import type { RulesState } from './types';

const pending = (s: RulesState) => getPendingSwitch(s);

describe('alerta de troca de lado', () => {
  it('dispara em 6, 12 e 18 pontos somados', () => {
    expect(pending(state(mix(3, 3)))).toBe(6);
    expect(pending(state(mix(7, 5)))).toBe(12);
    expect(pending(state(mix(9, 9), { confirmedSwitches: [6, 12] }))).toBe(18);
  });

  it('conta a soma das duas duplas, não os pontos de uma só', () => {
    expect(pending(state(mix(6, 0)))).toBe(6);
    expect(pending(state(mix(4, 1)))).toBeNull();
    expect(pending(state(mix(4, 3)))).toBeNull();
  });

  it('não dispara fora dos múltiplos nem no 0 x 0', () => {
    expect(pending(state([]))).toBeNull();
    expect(pending(state(mix(3, 2)))).toBeNull();
    expect(pending(state(mix(4, 3)))).toBeNull();
  });

  it('não dispara se a virada já foi confirmada', () => {
    expect(pending(state(mix(3, 3), { confirmedSwitches: [6] }))).toBeNull();
  });

  it('com 0 desliga o aviso', () => {
    expect(pending(state(mix(3, 3), { config: { switchEvery: 0 } }))).toBeNull();
  });

  it('respeita outro intervalo (X = 4)', () => {
    expect(pending(state(mix(2, 2), { config: { switchEvery: 4 } }))).toBe(4);
    expect(pending(state(mix(3, 3), { config: { switchEvery: 4 } }))).toBeNull();
  });

  it('não dispara no ponto que encerra o jogo', () => {
    // 18 x 6 = 24 pontos somados (múltiplo de 6) e o jogo termina.
    const s = state(mix(18, 6), { confirmedSwitches: [6, 12, 18] });
    expect(derive(s).finished).toBe(true);
    expect(pending(s)).toBeNull();
    // Mesmo sem confirmações anteriores, o fim vence.
    expect(pending(state(mix(18, 6)))).toBeNull();
  });

  it('desfazer o ponto final reabre o jogo sem alerta (23 pontos)', () => {
    // 18 x 6 termina; desfazer -> 17 x 6 (23 pontos), nenhum alerta.
    const s = undo(state(mix(18, 6), { confirmedSwitches: [6, 12, 18] }));
    expect(pending(s)).toBeNull();
  });
});

describe('confirmar a virada', () => {
  it('"Já viramos" registra a virada e inverte as duplas', () => {
    const s = state(mix(3, 3));
    expect(derive(s).flipped).toBe(false);
    const c = confirmSwitch(s);
    expect(c.confirmedSwitches).toEqual([6]);
    expect(derive(c).flipped).toBe(true);
    expect(derive(c).pendingSwitch).toBeNull();
  });

  it('libera os pontos de novo', () => {
    const c = confirmSwitch(state(mix(3, 3)));
    expect(addPoint(c, 'A').points.length).toBe(7);
  });

  it('a segunda virada volta ao lado original', () => {
    let s = confirmSwitch(state(mix(3, 3)));
    s = { ...s, points: mix(6, 6) };
    s = confirmSwitch(s);
    expect(s.confirmedSwitches).toEqual([6, 12]);
    expect(derive(s).flipped).toBe(false);
  });

  it('sem alerta pendente não muda nada', () => {
    const s = state(mix(3, 2));
    expect(confirmSwitch(s)).toBe(s);
  });
});

describe('desfazer e a virada', () => {
  it('desfazer com o alerta aberto remove o ponto e fecha o alerta', () => {
    const s = undo(state(mix(3, 3)));
    expect(s.points.length).toBe(5);
    expect(derive(s).pendingSwitch).toBeNull();
    expect(derive(s).flipped).toBe(false);
  });

  it('desfazer o ponto da virada depois de confirmar também desfaz a inversão', () => {
    const confirmed = confirmSwitch(state(mix(3, 3)));
    expect(derive(confirmed).flipped).toBe(true);
    const s = undo(confirmed);
    expect(s.points.length).toBe(5);
    expect(s.confirmedSwitches).toEqual([]);
    expect(derive(s).flipped).toBe(false);
  });

  it('desfazer um ponto posterior à virada mantém a inversão', () => {
    let s = confirmSwitch(state(mix(3, 3)));
    s = addPoint(s, 'A'); // 7 pontos
    s = undo(s); // volta para 6
    expect(s.confirmedSwitches).toEqual([6]);
    expect(derive(s).flipped).toBe(true);
    expect(derive(s).pendingSwitch).toBeNull();
  });

  it('desfazer a segunda virada mantém só a primeira', () => {
    const s = undo(state(mix(6, 6), { confirmedSwitches: [6, 12] }));
    expect(s.confirmedSwitches).toEqual([6]);
    expect(derive(s).flipped).toBe(true);
  });

  it('refazendo o ponto, o alerta volta a aparecer', () => {
    const confirmed = confirmSwitch(state(mix(3, 3)));
    const s = addPoint(undo(confirmed), 'B'); // de novo 6 pontos
    expect(derive(s).pendingSwitch).toBe(6);
  });
});
