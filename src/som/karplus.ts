function aleatorio(semente: number) {
  let s = semente >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function gerarKarplus(freq: number, sampleRate: number, segundos: number, semente = 1): Float32Array {
  const n = Math.max(1, Math.floor(sampleRate * segundos));
  const out = new Float32Array(n);
  const periodo = Math.max(2, sampleRate / freq - 0.5);
  const tamanho = Math.max(8, Math.ceil(periodo) + 2);
  const linha = new Float32Array(tamanho);
  const rand = aleatorio(semente);
  const cheios = Math.max(2, Math.floor(periodo));
  for (let i = 0; i < cheios; i++) linha[i] = rand() * 2 - 1;
  let escrita = 0;
  let anterior = 0;
  const amortecimento = 0.996;
  const ataque = Math.max(1, Math.floor(sampleRate * 0.0015));
  for (let i = 0; i < n; i++) {
    let leitura = escrita - periodo;
    leitura %= tamanho;
    if (leitura < 0) leitura += tamanho;
    const i0 = Math.floor(leitura) % tamanho;
    const frac = leitura - Math.floor(leitura);
    const i1 = (i0 + 1) % tamanho;
    const amostra = linha[i0] * (1 - frac) + linha[i1] * frac;
    const y = amortecimento * 0.5 * (amostra + anterior);
    anterior = amostra;
    linha[escrita] = y;
    escrita = (escrita + 1) % tamanho;
    const entra = Math.min(1, i / ataque);
    out[i] = y * entra;
  }
  const saida = Math.max(1, Math.floor(sampleRate * 0.004));
  for (let i = 0; i < saida && i < n; i++) out[n - 1 - i] *= i / saida;
  return out;
}

export function estimarFrequencia(buf: Float32Array, sampleRate: number): number {
  const inicio = Math.min(buf.length - 8, Math.floor(sampleRate * 0.03));
  const minLag = Math.max(2, Math.floor(sampleRate / 4000));
  const maxLag = Math.min(buf.length - inicio - 2, Math.floor(sampleRate / 30));
  let melhor = minLag;
  let melhorC = -Infinity;
  const len = Math.min(4000, buf.length - inicio - maxLag - 1);
  for (let lag = minLag; lag <= maxLag; lag++) {
    let c = 0;
    for (let i = 0; i < len; i += 2) c += buf[inicio + i] * buf[inicio + i + lag];
    if (c > melhorC) {
      melhorC = c;
      melhor = lag;
    }
  }
  const vizinho = (lag: number) => {
    let c = 0;
    for (let i = 0; i < len; i += 2) c += buf[inicio + i] * buf[inicio + i + lag];
    return c;
  };
  const c0 = melhorC;
  const cm = melhor > minLag ? vizinho(melhor - 1) : c0;
  const cp = melhor < maxLag ? vizinho(melhor + 1) : c0;
  const denom = cm - 2 * c0 + cp;
  const ajuste = denom === 0 ? 0 : (0.5 * (cm - cp)) / denom;
  return sampleRate / (melhor + ajuste);
}

export function cents(obtida: number, alvo: number): number {
  return 1200 * Math.log2(obtida / alvo);
}

export const PARCIAIS_PIANO = [
  { razao: 1, amplitude: 1, decaimento: 1.7 },
  { razao: 2, amplitude: 0.48, decaimento: 1.25 },
  { razao: 3, amplitude: 0.22, decaimento: 0.85 },
  { razao: 4, amplitude: 0.12, decaimento: 0.58 },
  { razao: 5, amplitude: 0.07, decaimento: 0.4 },
  { razao: 6, amplitude: 0.04, decaimento: 0.3 },
] as const;

export function frequenciasPiano(freq: number): number[] {
  return PARCIAIS_PIANO.map((p, i) => freq * p.razao * (i === 0 ? 1 : 1 + 0.00015 * p.razao * p.razao));
}
