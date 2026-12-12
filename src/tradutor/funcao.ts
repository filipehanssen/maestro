import type { Funcao } from './tipos.js';

const POR_INTERVALO: Record<number, Funcao> = {
  0: 'fundamental',
  1: 'extensao',
  2: 'extensao',
  3: 'terca',
  4: 'terca',
  5: 'extensao',
  6: 'quinta',
  7: 'quinta',
  8: 'quinta',
  9: 'setima',
  10: 'setima',
  11: 'setima',
};

export function funcaoDeGrau(grau: number): Funcao {
  if (grau === 1) return 'fundamental';
  if (grau === 3) return 'terca';
  if (grau === 5) return 'quinta';
  return 'neutra';
}

export function funcoesDoAcorde(midis: number[]): Funcao[] {
  const base = midis[0] ?? 0;
  return midis.map((midi, i) => {
    if (i === 0) return 'fundamental';
    const intervalo = (((midi - base) % 12) + 12) % 12;
    return POR_INTERVALO[intervalo] ?? 'extensao';
  });
}
