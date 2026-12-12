/** Nível de voz por janela, normalizado, para a esfera seguir o ataque. */
export function envelopeAmostras(amostras: Float32Array, sampleRate: number, janelaMs = 20): number[] {
  if (!amostras.length || sampleRate <= 0) return [];
  const hop = Math.max(1, Math.round((sampleRate * janelaMs) / 1000));
  const bruto: number[] = [];
  for (let i = 0; i < amostras.length; i += hop) {
    let soma = 0;
    let pico = 0;
    const fim = Math.min(amostras.length, i + hop);
    const n = fim - i;
    for (let j = i; j < fim; j++) {
      const v = amostras[j];
      soma += v * v;
      const a = v < 0 ? -v : v;
      if (a > pico) pico = a;
    }
    bruto.push(Math.max(Math.sqrt(soma / n), pico * 0.85));
  }
  let max = 0;
  for (const v of bruto) if (v > max) max = v;
  if (max < 1e-5) return bruto.map(() => 0);
  return bruto.map((v) => Math.min(1, v / max));
}

export function envelopeVoz(buffer: AudioBuffer, janelaMs = 20): number[] {
  return envelopeAmostras(buffer.getChannelData(0), buffer.sampleRate, janelaMs);
}

/** O ataque sobe logo; o resto desce. */
export function seguirAtaque(mostrado: number, alvo: number): number {
  return alvo > mostrado ? alvo : mostrado * 0.65;
}
