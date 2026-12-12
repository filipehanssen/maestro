import { readFileSync } from 'node:fs';
import en from '../src/i18n/en.json';
import pt from '../src/i18n/pt-PT.json';
import { FORMA } from '../src/ui/formas.js';
import { describe, expect, it } from 'vitest';

const css = readFileSync(new URL('../src/estilos.css', import.meta.url), 'utf8');
const bloco = css.match(/:root\s*\{([^}]+)\}/)?.[1] ?? '';
const variavel = (nome: string) => {
  const m = bloco.match(new RegExp(`${nome}\\s*:\\s*([^;]+);`));
  if (!m) throw new Error(`falta ${nome}`);
  return m[1].trim().split(/\s{2,}/)[0];
};

describe('textos da interface', () => {
  it('os dois dicionários têm as mesmas chaves', () => {
    expect(Object.keys(pt).sort()).toEqual(Object.keys(en).sort());
  });

  it('a frase de entrada é a combinada', () => {
    expect(pt['entrada.placeholder']).toBe('Escreve ou fala com o Maestro…');
    expect(en['entrada.placeholder']).toBe('Type or talk to the Maestro…');
  });

  it('não chama ao teclado "teclado musical"', () => {
    for (const valor of [...Object.values(pt), ...Object.values(en)]) {
      expect(valor.toLowerCase()).not.toContain('teclado musical');
      expect(valor.toLowerCase()).not.toContain('musical keyboard');
    }
    expect(pt.instrumento_teclado).toBe('Teclado');
    expect(en.instrumento_teclado).toBe('Keyboard');
    expect(pt.instrumento_guitarra).toBe('Guitarra');
    expect(en.instrumento_guitarra).toBe('Guitar');
  });
});

describe('formas das notas', () => {
  it('usa as seis formas combinadas', () => {
    expect(FORMA).toEqual({
      fundamental: 'circulo',
      terca: 'losango',
      quinta: 'triangulo',
      setima: 'quadrado',
      extensao: 'cruz',
      neutra: 'anel',
    });
  });
});

describe('contraste', () => {
  it('lê os tokens do :root e passa os 116 pares', () => {
    expect(variavel('--bg-0')).toBe('#080916');
    expect(variavel('--s-1')).toBe('#0E1128');
    expect(variavel('--s-2')).toBe('#151934');
    expect(variavel('--s-3')).toBe('#1E2347');
    expect(variavel('--s-4')).toBe('#2A3068');
    expect(variavel('--campo')).toBe('#0B0D1F');
    expect(variavel('--pista')).toBe('#0A0C1C');
    expect(variavel('--line-control')).toBe('#646C9E');
    expect(variavel('--t-1')).toBe('#EEF1FF');
    expect(variavel('--t-2')).toBe('#B4B9DE');
    expect(variavel('--t-3')).toBe('#9AA0C8');
    expect(variavel('--t-disabled')).toBe('#6C7199');
    expect(variavel('--icon')).toBe('#C9CFFF');
    expect(variavel('--nome-setima')).toBe('#FF6FCB');
    expect(variavel('--foco')).toBe('#18E7FF');
    expect(variavel('--primario-ativo')).toContain('#12C7DD');
    expect(variavel('--parar-ativo')).toContain('#EE3AAA');
    expect(css).not.toContain('--font-serif');

    const hex = (h: string) => {
      const limpo = h.replace('#', '');
      return [0, 2, 4].map((i) => parseInt(limpo.slice(i, i + 2), 16));
    };
    const lin = (c: number) => {
      c /= 255;
      return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
    };
    const L = (rgb: number[]) => 0.2126 * lin(rgb[0]) + 0.7152 * lin(rgb[1]) + 0.0722 * lin(rgb[2]);
    const over = (fg: number[], a: number, bg: number[]) => fg.map((v, i) => Math.round(v * a + bg[i] * (1 - a)));
    const cr = (a: number[], b: number[]) => {
      const x = L(a);
      const y = L(b);
      return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
    };
    const T = {
      bg0: variavel('--bg-0'), s1: variavel('--s-1'), s2: variavel('--s-2'), s3: variavel('--s-3'), s4: variavel('--s-4'),
      field: variavel('--campo'), t1: variavel('--t-1'), t2: variavel('--t-2'), t3: variavel('--t-3'),
      icon: variavel('--icon'), dis: variavel('--t-disabled'), cy: variavel('--cy'), ro: variavel('--ro'), ctl: variavel('--line-control'),
    };
    const P = (k: keyof typeof T) => hex(T[k]);
    const rows: { ok: boolean }[] = [];
    const add = (fg: number[], bg: number[], min: number) => rows.push({ ok: cr(fg, bg) >= min });
    const H = hex;
    add(P('s1'), P('bg0'), 1); add(P('s2'), P('bg0'), 1); add(P('s3'), P('bg0'), 1); add(P('s4'), P('bg0'), 1);
    for (const n of ['t1', 't2', 't3'] as const) for (const s of ['bg0', 's1', 's2', 's3', 's4'] as const) add(P(n), P(s), 4.5);
    add(P('t3'), P('field'), 4.5);
    add(P('t1'), P('field'), 4.5);
    const mae = over(H('#8B3AFF'), 0.07, P('s2'));
    add(P('t1'), mae, 4.5);
    add(P('t1'), over(H('#18E7FF'), 0.1, P('s2')), 4.5);
    add(P('t2'), P('s2'), 4.5);
    add(P('t1'), H('#2A3068'), 4.5);
    add(P('t1'), over(H('#A08CFF'), 0.22, mae), 4.5);
    const gradientes = ['--primario', '--primario-hover', '--primario-ativo', '--parar', '--parar-hover', '--parar-ativo'];
    for (const nome of gradientes) for (const s of variavel(nome).match(/#[0-9A-Fa-f]{6}/g) ?? []) add(P('bg0'), H(s), 4.5);
    add(P('dis'), P('s3'), 3);
    add(P('icon'), P('s3'), 3);
    add(P('icon'), P('s4'), 3);
    add(P('icon'), H('#232858'), 3);
    add(H('#FF8FD6'), over(H('#F93EB7'), 0.18, P('s3')), 3);
    add(P('ro'), P('s1'), 3);
    add(P('cy'), over(H('#18E7FF'), 0.12, P('s3')), 3);
    add(P('t3'), P('s3'), 3);
    add(P('ctl'), P('s1'), 3);
    add(P('ctl'), P('s2'), 3);
    for (const s of ['s1', 's2', 's3', 's4'] as const) add(P('cy'), P(s), 3);
    add(P('cy'), P('s4'), 3);
    add(P('t1'), P('s4'), 4.5);
    add(P('t2'), P('s2'), 4.5);
    add(P('t1'), P('s3'), 4.5);
    add(P('cy'), P('s3'), 3);
    add(P('t1'), P('s4'), 4.5);
    add(P('t1'), P('s2'), 4.5);
    add(P('t1'), P('s3'), 4.5);
    add(P('t2'), P('s2'), 3);
    const names = ['#18E7FF', '#A08CFF', '#FFB63E', '#FF6FCB', '#F93EB7', '#7FA6FF', '#EEF1FF'];
    for (const c of names) add(H(c), P('s3'), 4.5);
    for (const c of names) add(H(c), P('bg0'), 4.5);
    add(P('t2'), P('s3'), 4.5);
    const disc = H('#0B0D1F');
    const pal = ['#18E7FF', '#8B3AFF', '#FFB63E', '#F93EB7', '#2B6BFF', '#EEF1FF'];
    for (const c of pal) add(H(c), disc, 3);
    const ivory = H('#BFB394');
    const black = H('#14152B');
    add(disc, ivory, 3);
    for (const c of pal) {
      const face = H(c);
      const a = cr(disc, face);
      const b = cr(H('#EEF1FF'), face);
      add(a >= b ? disc : H('#EEF1FF'), face, 3);
    }
    add(H('#EEF1FF'), black, 3);
    add(ivory, P('s1'), 3);
    add(black, H('#05060F'), 1);
    for (const c of pal) add(H(c), ivory, 1);
    const board = H('#17110E');
    add(H('#C8CCE0'), board, 3);
    add(H('#B8956A'), board, 3);
    add(H('#7C8299'), board, 3);
    add(H('#BDB49C'), board, 3);
    add(H('#756F7C'), board, 3);
    add(P('t2'), P('s1'), 4.5);
    const track = H(variavel('--pista'));
    add(P('t2'), P('s1'), 4.5);
    add(H('#8C93BD'), track, 3);
    add(H('#8C93BD'), H('#2E3466'), 3);
    add(P('cy'), track, 3);
    add(H('#646C9E'), track, 3);
    add(P('t2'), track, 4.5);
    add(P('t1'), over(H('#18E7FF'), 0.16, track), 4.5);
    add(P('icon'), P('s1'), 3);
    add(P('t1'), P('s3'), 4.5);
    const falhas = rows.filter((r) => !r.ok);
    expect(rows.length).toBe(116);
    expect(falhas).toEqual([]);
  });
});
