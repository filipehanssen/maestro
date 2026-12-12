import { describe, expect, it } from 'vitest';
import { traduzir } from '../src/tradutor/index.js';
import type { Pacote, ResultadoOk } from '../src/tradutor/tipos.js';

function ok(entrada: unknown): ResultadoOk {
  const r = traduzir(entrada);
  expect(r.ok, !r.ok ? JSON.stringify(r.erros) : '').toBe(true);
  return r as ResultadoOk;
}

function falha(entrada: unknown, codigo: string) {
  const r = traduzir(entrada);
  expect(r.ok).toBe(false);
  if (!r.ok) {
    expect(r.erros.some((e) => e.codigo === codigo)).toBe(true);
    expect(r).not.toHaveProperty('pacote');
  }
  return r;
}

const TABELA = [
  ['C4', 60, 261.626, 40],
  ['B#3', 60, 261.626, 40],
  ['Cb4', 59, 246.942, 39],
  ['B3', 59, 246.942, 39],
  ['E#4', 65, 349.228, 45],
  ['F4', 65, 349.228, 45],
  ['F##3', 55, 195.998, 35],
  ['Bbb3', 57, 220, 37],
  ['A4', 69, 440, 49],
  ['A0', 21, 27.5, 1],
  ['C8', 108, 4186.009, 88],
  ['B#7', 108, 4186.009, 88],
] as const;

describe('enarmonia e teclas', () => {
  it('confirma a tabela 4.3', () => {
    for (const [nota, midi, hz, tecla] of TABELA) {
      const r = ok({ instrumento: 'teclado', eventos: [{ nota, duracao: 1 }] });
      const n = r.pacote.motor.notas[0];
      expect(n.midi, nota).toBe(midi);
      expect(n.freq_hz, nota).toBe(hz);
      expect(n.ref).toEqual({ tecla });
      expect(r.pacote.visual.eventos[0].notas[0].tecla).toBe(tecla);
    }
  });

  it('recusa G#0, Ab0 e C#8 no teclado e D#6 na guitarra', () => {
    for (const nota of ['G#0', 'Ab0']) {
      const r = falha({ instrumento: 'teclado', eventos: [{ nota, duracao: 1 }] }, 'FORA_DA_GAMA');
      if (!r.ok) expect(r.erros[0].sugestao).toBe(nota[0] === 'G' ? 'G#1' : 'Ab1');
    }
    const agudo = falha({ instrumento: 'teclado', eventos: [{ nota: 'C#8', duracao: 1 }] }, 'FORA_DA_GAMA');
    if (!agudo.ok) expect(agudo.erros[0].sugestao).toBe('C#7');
    const guitarra = falha(
      { instrumento: 'guitarra', eventos: [{ nota: 'C4', duracao: 1 }, { nota: 'D4', duracao: 1 }, { nota: 'D#6', duracao: 1 }] },
      'FORA_DA_GAMA',
    );
    if (!guitarra.ok) {
      expect(guitarra.erros[0].evento).toBe(3);
      expect(guitarra.erros[0].sugestao).toBe('D#5');
      expect(guitarra.erros[0].mensagem).toMatch(/Nada foi tocado/);
    }
  });
});

describe('exemplos do material', () => {
  it('tríade de Dó maior no teclado', () => {
    const r = ok({
      instrumento: 'teclado',
      titulo: 'Tríade de Dó maior',
      eventos: [{ notas: ['C4', 'E4', 'G4'], duracao: 3, rotulo: 'C' }],
    });
    const notas = r.pacote.motor.notas;
    expect(notas.map((n) => (n.ref as { tecla: number }).tecla)).toEqual([40, 44, 47]);
    expect(new Set(notas.map((n) => n.t_ms)).size).toBe(1);
    expect(r.pacote.visual.eventos[0].notas.map((n) => n.funcao)).toEqual(['fundamental', 'terca', 'quinta']);
    expect(r.pacote.visual.tipo === 'teclado' && r.pacote.visual.minimapa.janela).toEqual({
      tecla_inicio: 28,
      tecla_fim: 51,
    });
    expect(r.pacote.esfera.pulsos).toEqual([{ t_ms: 0, acao: 'playNote' }]);
  });

  it('tríade de Dó maior na guitarra, posições do material', () => {
    const r = ok({
      instrumento: 'guitarra',
      eventos: [
        {
          notas: [
            { nota: 'C3', corda: 5, casa: 3 },
            { nota: 'E3', corda: 4, casa: 2 },
            { nota: 'G3', corda: 3, casa: 0 },
          ],
          duracao: 3,
        },
      ],
    });
    expect(r.posicoes).toEqual(['C3[5/3]', 'E3[4/2]', 'G3[3/0]']);
    expect(r.pacote.visual.tipo === 'guitarra' && r.pacote.visual.minimapa.janela).toEqual({
      posicao: 1,
      casa_inicio: 1,
      casa_fim: 5,
      mostrar_corda_solta: true,
    });
    if (r.pacote.visual.tipo === 'guitarra') {
      expect(r.pacote.visual.trastes).toBe(22);
      expect(r.pacote.visual.cordas.map((c) => c.midi_solta)).toEqual([64, 59, 55, 50, 45, 40]);
    }
  });

  it('Fá sustenido maior: Mi♯ soa Fá, janela 40–63', () => {
    const r = ok({
      instrumento: 'teclado',
      eventos: [
        { nota: 'F#4', duracao: 1, grau: 1 },
        { nota: 'G#4', duracao: 1, grau: 2 },
        { nota: 'A#4', duracao: 1, grau: 3 },
        { nota: 'B4', duracao: 1, grau: 4 },
        { nota: 'C#5', duracao: 1, grau: 5 },
        { nota: 'D#5', duracao: 1, grau: 6 },
        { nota: 'E#5', duracao: 1, grau: 7 },
        { nota: 'F#5', duracao: 2, grau: 1 },
      ],
    });
    const e7 = r.pacote.visual.eventos[6].notas[0];
    expect(e7).toMatchObject({ escrita: 'E#5', soa_como: 'F5', midi: 77, tecla: 57, funcao: 'neutra' });
    expect(r.pacote.motor.notas[6].ref).toEqual({ tecla: 57 });
    expect(r.pacote.visual.tipo === 'teclado' && r.pacote.visual.minimapa.janela).toEqual({
      tecla_inicio: 40,
      tecla_fim: 63,
    });
  });

  it('Ré bemol maior, acorde ii', () => {
    const teclado = ok({
      instrumento: 'teclado',
      eventos: [{ notas: ['Eb4', 'Gb4', 'Bb4'], duracao: 3, rotulo: 'ii · Ebm' }],
    });
    expect(teclado.pacote.motor.notas.map((n) => (n.ref as { tecla: number }).tecla)).toEqual([43, 46, 50]);
    const guitarra = ok({
      instrumento: 'guitarra',
      eventos: [
        {
          notas: [
            { nota: 'Eb3', corda: 5, casa: 6 },
            { nota: 'Gb3', corda: 4, casa: 4 },
            { nota: 'Bb3', corda: 3, casa: 3 },
          ],
          duracao: 3,
        },
      ],
    });
    expect(guitarra.posicoes).toEqual(['Eb3[5/6]', 'Gb3[4/4]', 'Bb3[3/3]']);
    expect(guitarra.pacote.visual.tipo === 'guitarra' && guitarra.pacote.visual.minimapa.janela).toEqual({
      posicao: 3,
      casa_inicio: 3,
      casa_fim: 7,
      mostrar_corda_solta: false,
    });
  });
});

describe('dedilhação e janelas', () => {
  it('recusa C3 E3 G3 C6 e Dó maior fora da posição', () => {
    falha(
      { instrumento: 'guitarra', eventos: [{ notas: ['C3', 'E3', 'G3', 'C6'], duracao: 3 }] },
      'ACORDE_IMPOSSIVEL',
    );
    const notas = ['C4', 'D4', 'E4', 'F4', 'G4', 'A4', 'B4', 'C5'].map((nota, i, arr) => ({
      nota,
      duracao: i === arr.length - 1 ? 2 : 1,
    }));
    falha({ instrumento: 'guitarra', posicao: 1, eventos: notas }, 'POSICAO_IMPOSSIVEL');
    falha({ instrumento: 'guitarra', posicao: 3, eventos: notas }, 'POSICAO_IMPOSSIVEL');
    const naPosicao = ok({ instrumento: 'guitarra', posicao: 5, eventos: notas });
    expect(naPosicao.posicoes).toEqual([
      'C4[3/5]',
      'D4[3/7]',
      'E4[2/5]',
      'F4[2/6]',
      'G4[2/8]',
      'A4[1/5]',
      'B4[1/7]',
      'C5[1/8]',
    ]);
  });

  it('Fá sustenido maior na guitarra cai nas casas 1–9', () => {
    const r = ok({
      instrumento: 'guitarra',
      eventos: ['F#2', 'G#2', 'A#2', 'B2', 'C#3', 'D#3', 'E#3', 'F#3'].map((nota, i, a) => ({
        nota,
        duracao: i === a.length - 1 ? 2 : 1,
      })),
    });
    expect(r.posicoes).toEqual([
      'F#2[6/2]',
      'G#2[6/4]',
      'A#2[5/1]',
      'B2[5/2]',
      'C#3[5/4]',
      'D#3[5/6]',
      'E#3[5/8]',
      'F#3[5/9]',
    ]);
    expect(r.pacote.visual.tipo === 'guitarra' && r.pacote.visual.minimapa.janela).toMatchObject({
      posicao: 1,
      casa_inicio: 1,
      casa_fim: 9,
    });
    expect(r.resumo).toContain('casas 1–9');
  });

  it('janela do teclado de Dó4 a Dó5', () => {
    const r = ok({
      instrumento: 'teclado',
      eventos: ['C4', 'D4', 'E4', 'F4', 'G4', 'A4', 'B4', 'C5'].map((nota) => ({ nota, duracao: 1 })),
    });
    expect(r.pacote.visual.tipo === 'teclado' && r.pacote.visual.minimapa.janela).toEqual({
      tecla_inicio: 40,
      tecla_fim: 63,
    });
  });
});

describe('códigos de erro', () => {
  it('cobre a tabela 3.4', () => {
    falha('isto não é json', 'JSON_INVALIDO');
    falha({ instrumento: 'teclado', eventos: [{ nota: 'C4' }] }, 'CAMPO_EM_FALTA');
    falha({ instrumento: 'teclado', eventos: [{ nota: 'C4', duracao_s: 1 }] }, 'CAMPO_DESCONHECIDO');
    falha({ instrumento: 'piano', eventos: [{ nota: 'C4', duracao: 1 }] }, 'INSTRUMENTO_DESCONHECIDO');
    falha({ instrumento: 'teclado', eventos: [{ nota: 'Mi4', duracao: 1 }] }, 'NOTA_INVALIDA');
    falha({ instrumento: 'teclado', eventos: [{ nota: 'C9', duracao: 1 }] }, 'NOTA_INVALIDA');
    falha({ instrumento: 'guitarra', eventos: [{ nota: 'D#6', duracao: 1 }] }, 'FORA_DA_GAMA');
    falha({ instrumento: 'teclado', eventos: [{ notas: ['E#4', 'F4'], duracao: 1 }] }, 'NOTA_REPETIDA');
    falha({ instrumento: 'guitarra', eventos: [{ notas: ['C3', 'D3', 'E3', 'F3', 'G3', 'A3', 'B3'], duracao: 1 }] }, 'DEMASIADAS_NOTAS');
    falha({ instrumento: 'teclado', eventos: [{ nota: 'C4', duracao: 0 }] }, 'DURACAO_INVALIDA');
    falha({ instrumento: 'teclado', tempo: 10, eventos: [{ nota: 'C4', duracao: 1 }] }, 'TEMPO_INVALIDO');
    falha(
      { instrumento: 'teclado', eventos: Array.from({ length: 65 }, () => ({ nota: 'C4', duracao: 1 })) },
      'DEMASIADOS_EVENTOS',
    );
    falha(
      { instrumento: 'teclado', eventos: Array.from({ length: 40 }, () => ({ nota: 'C4', duracao: 4 })) },
      'DURACAO_TOTAL_EXCEDIDA',
    );
    falha({ instrumento: 'guitarra', eventos: [{ nota: 'G2', duracao: 1, corda: 6 }] }, 'POSICAO_INCOMPLETA');
    falha(
      {
        instrumento: 'guitarra',
        eventos: [{ notas: [{ nota: 'C3', corda: 5, casa: 3 }, { nota: 'E3' }], duracao: 1 }],
      },
      'POSICAO_INCOMPLETA',
    );
    falha({ instrumento: 'guitarra', eventos: [{ nota: 'G2', duracao: 1, corda: 6, casa: 4 }] }, 'POSICAO_INCOERENTE');
    falha(
      {
        instrumento: 'guitarra',
        eventos: [
          {
            notas: [
              { nota: 'E3', corda: 4, casa: 2 },
              { nota: 'G3', corda: 4, casa: 5 },
            ],
            duracao: 1,
          },
        ],
      },
      'CORDA_REPETIDA',
    );
  });
});

describe('cores por função', () => {
  function funcoes(pacote: Pacote) {
    return pacote.visual.eventos[0].notas.map((n) => n.funcao);
  }

  it('atribui o papel e não a altura', () => {
    expect(funcoes(ok({ instrumento: 'teclado', eventos: [{ notas: ['C4', 'E4', 'G4'], duracao: 1 }] }).pacote)).toEqual([
      'fundamental',
      'terca',
      'quinta',
    ]);
    expect(funcoes(ok({ instrumento: 'teclado', eventos: [{ notas: ['C4', 'G4'], duracao: 1 }] }).pacote)).toEqual([
      'fundamental',
      'quinta',
    ]);
    expect(funcoes(ok({ instrumento: 'teclado', eventos: [{ notas: ['C4', 'E4'], duracao: 1 }] }).pacote)).toEqual([
      'fundamental',
      'terca',
    ]);
    expect(funcoes(ok({ instrumento: 'teclado', eventos: [{ notas: ['G3', 'B3', 'D4', 'F4'], duracao: 1 }] }).pacote)).toEqual([
      'fundamental',
      'terca',
      'quinta',
      'setima',
    ]);
    const escala = ok({
      instrumento: 'teclado',
      eventos: [1, 2, 3, 4, 5, 6, 7].map((grau) => ({ nota: 'C4', duracao: 1, grau })),
    });
    expect(escala.pacote.visual.eventos.map((e) => e.notas[0].funcao)).toEqual([
      'fundamental',
      'neutra',
      'terca',
      'neutra',
      'quinta',
      'neutra',
      'neutra',
    ]);
    expect(
      ok({ instrumento: 'teclado', eventos: [{ nota: 'D4', duracao: 1 }] }).pacote.visual.eventos[0].notas[0].funcao,
    ).toBe('fundamental');
    expect(funcoes(ok({ instrumento: 'teclado', eventos: [{ notas: ['C4', 'G3', 'E5'], duracao: 1 }] }).pacote)).toEqual([
      'fundamental',
      'quinta',
      'terca',
    ]);
  });
});

describe('símbolos e pacote', () => {
  it('normaliza sustenidos unicode e não emite cor', () => {
    const r = ok({ instrumento: 'teclado', eventos: [{ nota: 'E♯4', duracao: 1 }] });
    const nota = r.pacote.visual.eventos[0].notas[0];
    expect(nota.escrita).toBe('E#4');
    expect(nota.soa_como).toBe('F4');
    expect(nota).not.toHaveProperty('cor_hex');
    expect(nota).not.toHaveProperty('nome_pt');
  });
});
