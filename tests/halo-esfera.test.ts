import { alphaHalo, folgaHalo, STOPS_HALO } from '../src/esfera/halo.js';
import { describe, expect, it } from 'vitest';

describe('halo da esfera', () => {
  it('termina em alpha 0, desce a partir de 0,45 e o declive final é suave', () => {
    expect(alphaHalo(1)).toBe(0);
    expect(STOPS_HALO[STOPS_HALO.length - 1]).toEqual([1, 0]);
    let anterior = alphaHalo(0.45);
    for (let f = 0.46; f <= 1; f += 0.01) {
      const agora = alphaHalo(Number(f.toFixed(2)));
      expect(agora).toBeLessThanOrEqual(anterior + 1e-9);
      anterior = agora;
    }
    const eps = 0.001;
    const declive = (alphaHalo(1 - eps) - alphaHalo(1)) / eps;
    expect(declive).toBeLessThanOrEqual(0.01);
  });

  it('os stops seguem a cauda e a margem de 0,9 r deixa folga', () => {
    for (const [f, fator] of STOPS_HALO) expect(Number(alphaHalo(f).toFixed(4))).toBeCloseTo(fator, 4);
    expect(Number(folgaHalo(0).toFixed(3))).toBeLessThan(0);
    expect(Number(folgaHalo(0.9).toFixed(3))).toBeCloseTo(0.25, 2);
    expect(folgaHalo(0.9) * 0.91).toBeGreaterThanOrEqual(0.18);
  });
});
