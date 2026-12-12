import { describe, expect, it } from 'vitest';
import { cents, estimarFrequencia, frequenciasPiano, gerarKarplus } from '../src/som/karplus.js';
import { frequencia } from '../src/tradutor/notas.js';

describe('afinação', () => {
  it('o Lá4 do tradutor é 440 Hz', () => {
    expect(frequencia(69)).toBe(440);
  });

  it('a fundamental do piano é exacta', () => {
    expect(frequenciasPiano(440)[0]).toBe(440);
    expect(Math.abs(cents(frequenciasPiano(261.626)[0], 261.626))).toBeLessThanOrEqual(1);
  });

  it('a corda Karplus-Strong fica a menos de 1 cêntimo', () => {
    const taxa = 48000;
    for (const alvo of [110, 220, 440, 261.626, 329.628]) {
      const buf = gerarKarplus(alvo, taxa, 1.2, 7);
      const obtida = estimarFrequencia(buf, taxa);
      expect(Math.abs(cents(obtida, alvo)), `${alvo} → ${obtida}`).toBeLessThanOrEqual(1);
    }
  });
});
