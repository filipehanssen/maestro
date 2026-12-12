/** Stops do halo (alpha relativo). O trecho 0–0,45 segue o perfil antigo. */
export const STOPS_HALO: ReadonlyArray<readonly [number, number]> = [
  [0, 1],
  [0.45, 0.58],
  [0.56, 0.4454],
  [0.67, 0.2923],
  [0.78, 0.1485],
  [0.89, 0.0418],
  [0.945, 0.011],
  [1, 0],
];

export function alphaHalo(fracao: number): number {
  if (fracao <= 0.45) return 1 - (1 - 0.58) * (fracao / 0.45);
  const t = (fracao - 0.45) / 0.55;
  return 0.58 * (1 - t) * (1 - t) * (1 + t);
}

/** Centro do halo (x, y) e raio, em múltiplos de r. Os cinco halos do memorial. */
export const HALOS = [
  { nome: 'central', x: 0, y: 0, raio: 2.05 },
  { nome: 'azul', x: -0.62, y: -0.28, raio: 1.45 },
  { nome: 'rosa', x: 0.64, y: 0.22, raio: 1.4 },
  { nome: 'laranja', x: 0.52, y: 0.68, raio: 1.12 },
  { nome: 'superior', x: -0.08, y: -0.82, raio: 1.1 },
] as const;

/** Distância do centro do palco à borda do canvas, com margem de 0,9 r. */
export function folgaHalo(margem = 0.9): number {
  const extensao = { esq: 0, dir: 0, cima: 0, baixo: 0 };
  for (const h of HALOS) {
    extensao.esq = Math.max(extensao.esq, -h.x + h.raio);
    extensao.dir = Math.max(extensao.dir, h.x + h.raio);
    extensao.cima = Math.max(extensao.cima, -h.y + h.raio);
    extensao.baixo = Math.max(extensao.baixo, h.y + h.raio);
  }
  const w0 = 1 / 0.32;
  const h0 = 1 / 0.35;
  const borda = {
    esq: w0 / 2 + margem,
    dir: w0 / 2 + margem,
    cima: 0.49 * h0 + margem,
    baixo: 0.51 * h0 + margem,
  };
  return Math.min(
    borda.esq - extensao.esq,
    borda.dir - extensao.dir,
    borda.cima - extensao.cima,
    borda.baixo - extensao.baixo,
  );
}
