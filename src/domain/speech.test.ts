import { describe, expect, it } from 'vitest';
import { scoreSpeech, SWITCH_SPEECH, winSpeech, type TeamNames } from './speech';
import { mix, pts } from './testUtils';

const names: TeamNames = { A: ['Ana', 'Bia'], B: ['Caio', 'Davi'] };

describe('texto da voz', () => {
  it('fala primeiro os pontos de quem saca: "Ana e Bia, 5 a 3"', () => {
    // A fez o último ponto -> A saca.
    const p = [...pts('BBB'), ...pts('AAAAA')];
    expect(scoreSpeech(names, p, 'B')).toBe('Ana e Bia, 5 a 3');
  });

  it('quem saca está perdendo: o placar dele vem primeiro mesmo assim', () => {
    const p = [...pts('AAAAA'), ...pts('BBB')]; // B fez o último ponto
    expect(scoreSpeech(names, p, 'A')).toBe('Caio e Davi, 3 a 5');
  });

  it('no empate vale a mesma ordem (quem saca primeiro)', () => {
    expect(scoreSpeech(names, pts('AABB'), 'A')).toBe('Caio e Davi, 2 a 2');
    expect(scoreSpeech(names, pts('BBAA'), 'A')).toBe('Ana e Bia, 2 a 2');
  });

  it('antes do primeiro ponto usa a dupla que começa sacando', () => {
    expect(scoreSpeech(names, [], 'B')).toBe('Caio e Davi, 0 a 0');
    expect(scoreSpeech(names, [], 'A')).toBe('Ana e Bia, 0 a 0');
  });

  it('texto do fim de jogo', () => {
    expect(winSpeech(names, 'A', mix(18, 16))).toBe('Fim de jogo. Vitória de Ana e Bia, 18 a 16');
  });

  it('texto do alerta de virada', () => {
    expect(SWITCH_SPEECH).toBe('Virar de lado');
  });
});
