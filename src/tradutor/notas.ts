const LETRA: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
const ACIDENTE: Record<string, number> = { '': 0, '#': 1, '##': 2, b: -1, bb: -2 };
const SH = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
const FL = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B'];
const RE = /^([A-G])(##|#|bb|b)?([0-8])$/;

export interface NotaParse {
  letra: string;
  acc: number;
  oct: number;
  midi: number;
  escrita: string;
}

export function normalizarNota(texto: string): string {
  return texto
    .replace(/♯♯|𝄪/g, '##')
    .replace(/♭♭|𝄫/g, 'bb')
    .replace(/♯/g, '#')
    .replace(/♭/g, 'b');
}

export function accTexto(acc: number): string {
  if (acc === 1) return '#';
  if (acc === 2) return '##';
  if (acc === -1) return 'b';
  if (acc === -2) return 'bb';
  return '';
}

export function analisarNota(bruto: string): NotaParse | null {
  if (typeof bruto !== 'string') return null;
  const escrita = normalizarNota(bruto.trim());
  const m = RE.exec(escrita);
  if (!m) return null;
  const letra = m[1];
  const acc = ACIDENTE[m[2] ?? ''] ?? 0;
  const oct = Number(m[3]);
  const midi = 12 * (oct + 1) + LETRA[letra] + acc;
  return { letra, acc, oct, midi, escrita: letra + accTexto(acc) + String(oct) };
}

export function frequencia(midi: number): number {
  return Number((440 * 2 ** ((midi - 69) / 12)).toFixed(3));
}

export function soaComo(nota: NotaParse): string | null {
  const pc = ((nota.midi % 12) + 12) % 12;
  const nome = (nota.acc > 0 ? SH : FL)[pc];
  const oct = Math.floor(nota.midi / 12) - 1;
  const canonico = nome + String(oct);
  return canonico === nota.escrita ? null : canonico;
}

export function sugerirOitava(nota: NotaParse, min: number, max: number): string | undefined {
  let melhor: { dist: number; oct: number; texto: string } | null = null;
  for (let oct = 0; oct <= 8; oct++) {
    const midi = 12 * (oct + 1) + LETRA[nota.letra] + nota.acc;
    if (midi < min || midi > max || midi === nota.midi) continue;
    const dist = Math.abs(midi - nota.midi);
    if (!melhor || dist < melhor.dist || (dist === melhor.dist && oct < melhor.oct)) {
      melhor = { dist, oct, texto: nota.letra + accTexto(nota.acc) + String(oct) };
    }
  }
  return melhor?.texto;
}

export function ePreta(midi: number): boolean {
  return [1, 3, 6, 8, 10].includes(((midi % 12) + 12) % 12);
}

export function nomeQueSoa(midi: number, preferirSustenido: boolean): string {
  const pc = ((midi % 12) + 12) % 12;
  const nome = (preferirSustenido ? SH : FL)[pc];
  const oct = Math.floor(midi / 12) - 1;
  return nome + String(oct);
}
