import { describe, expect, it } from 'vitest';
import { envelopeAmostras, seguirAtaque } from '../src/ui/voz-envelope.js';

describe('envelope da voz', () => {
  it('o pico do ataque fica no início e normaliza a 1', () => {
    const dados = new Float32Array(1000);
    dados[10] = 1;
    const env = envelopeAmostras(dados, 1000, 20);
    expect(env.length).toBe(50);
    expect(env[0]).toBeCloseTo(1);
    expect(env[0]).toBeGreaterThan(env[env.length - 1]);
  });

  it('silêncio fica a zero', () => {
    expect(envelopeAmostras(new Float32Array(200), 1000, 20).every((v) => v === 0)).toBe(true);
    expect(envelopeAmostras(new Float32Array(0), 1000)).toEqual([]);
  });

  it('o ataque sobe de imediato e a queda é parcial', () => {
    expect(seguirAtaque(0.2, 0.9)).toBeCloseTo(0.9);
    expect(seguirAtaque(0.8, 0.2)).toBeCloseTo(0.52);
  });
});
