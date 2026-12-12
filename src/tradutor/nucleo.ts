import { funcoesDoAcorde, funcaoDeGrau } from './funcao.js';
import { AFINACAO, mensagemPosicaoIncoerente, midiNaCasa } from './guitarra.js';
import { analisarNota, frequencia, soaComo, sugerirOitava } from './notas.js';
import { idsInstrumentos, obterInstrumento } from './registo.js';
import type {
  ErroTradutor,
  EventoResolvido,
  EventoVisual,
  NotaMotor,
  NotaResolvida,
  NotaVisual,
  Pacote,
  RefPosicao,
  Resultado,
} from './tipos.js';

const CAMPOS_COMANDO = new Set(['instrumento', 'eventos', 'tempo', 'titulo', 'posicao']);
const CAMPOS_EVENTO = new Set(['nota', 'notas', 'pausa', 'duracao', 'rotulo', 'grau', 'corda', 'casa']);
const CAMPOS_NOTA = new Set(['nota', 'corda', 'casa']);
const MAX_ERROS = 10;

function segundosPt(ms: number): string {
  return (ms / 1000).toFixed(1).replace('.', ',');
}

function eObjeto(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

export function traduzir(entrada: unknown): Resultado {
  let comando: unknown = entrada;
  if (typeof entrada === 'string') {
    try {
      comando = JSON.parse(entrada);
    } catch {
      return falha([
        {
          codigo: 'JSON_INVALIDO',
          mensagem: 'O comando não é JSON válido. Reenvia só o objeto JSON.',
        },
      ]);
    }
  }
  if (!eObjeto(comando)) {
    return falha([
      {
        codigo: 'JSON_INVALIDO',
        mensagem: 'O comando não é JSON válido. Reenvia só o objeto JSON.',
      },
    ]);
  }

  const erros: ErroTradutor[] = [];
  const avisos: string[] = [];
  const por = (e: ErroTradutor) => {
    if (erros.length < MAX_ERROS) erros.push(e);
  };

  for (const chave of Object.keys(comando)) {
    if (!CAMPOS_COMANDO.has(chave)) {
      por({
        codigo: 'CAMPO_DESCONHECIDO',
        mensagem:
          chave === 'duracao_s'
            ? 'Campo `duracao_s` não existe. Usa `duracao` em tempos (com tempo 60, 1 tempo = 1 s).'
            : `Campo \`${chave}\` não existe.`,
      });
    }
  }

  const idInst = comando.instrumento;
  const inst = typeof idInst === 'string' ? obterInstrumento(idInst) : undefined;
  if (idInst == null || idInst === '') {
    por({ codigo: 'CAMPO_EM_FALTA', mensagem: 'Falta o campo `instrumento`.' });
  } else if (!inst) {
    por({
      codigo: 'INSTRUMENTO_DESCONHECIDO',
      mensagem: `Instrumento \`${String(idInst)}\` não existe. Disponíveis: ${idsInstrumentos().join(', ')}.`,
    });
  }

  if (!Array.isArray(comando.eventos)) {
    por({ codigo: 'CAMPO_EM_FALTA', mensagem: 'Falta o campo `eventos`.' });
    return falha(erros);
  }
  if (comando.eventos.length === 0) {
    por({ codigo: 'CAMPO_EM_FALTA', mensagem: 'O comando não tem eventos.' });
  }
  if (comando.eventos.length > 64) {
    por({
      codigo: 'DEMASIADOS_EVENTOS',
      mensagem: 'Máximo de 64 eventos e 120 s por comando. Divide em dois comandos.',
    });
  }

  let tempo = 60;
  if (comando.tempo !== undefined) {
    if (typeof comando.tempo !== 'number' || !Number.isFinite(comando.tempo) || comando.tempo < 20 || comando.tempo > 240) {
      por({ codigo: 'TEMPO_INVALIDO', mensagem: '`tempo` tem de estar entre 20 e 240 batidas por minuto.' });
    } else tempo = comando.tempo;
  }

  let titulo: string | null = null;
  if (comando.titulo !== undefined) {
    if (typeof comando.titulo !== 'string') {
      por({ codigo: 'CAMPO_DESCONHECIDO', mensagem: 'O campo `titulo` tem de ser texto.' });
    } else {
      const limpo = comando.titulo.trim();
      titulo = limpo ? limpo.slice(0, 40) : null;
      if (limpo.length > 40) avisos.push('O `titulo` foi cortado a 40 caracteres.');
    }
  }

  let posicao: number | null = null;
  if (comando.posicao !== undefined) {
    if (inst?.descrever().id !== 'guitarra') {
      avisos.push('O campo `posicao` foi ignorado (o teclado não o usa).');
    } else if (!Number.isInteger(comando.posicao) || (comando.posicao as number) < 1 || (comando.posicao as number) > 18) {
      por({
        codigo: 'POSICAO_IMPOSSIVEL',
        mensagem: '`posicao` tem de ser um inteiro de 1 a 18.',
      });
    } else posicao = comando.posicao as number;
  }

  const desc = inst?.descrever();
  const eventos: EventoResolvido[] = [];

  comando.eventos.forEach((bruto, indice) => {
    const numero = indice + 1;
    if (!eObjeto(bruto)) {
      por({ codigo: 'CAMPO_EM_FALTA', evento: numero, mensagem: `O evento ${numero} não é um objeto.` });
      return;
    }
    for (const chave of Object.keys(bruto)) {
      if (!CAMPOS_EVENTO.has(chave)) {
        por({
          codigo: 'CAMPO_DESCONHECIDO',
          evento: numero,
          mensagem:
            chave === 'duracao_s'
              ? `Evento ${numero}: campo \`duracao_s\` não existe. Usa \`duracao\` em tempos (com tempo 60, 1 tempo = 1 s).`
              : `Evento ${numero}: campo \`${chave}\` não existe.`,
        });
      }
    }

    const formas = [bruto.nota !== undefined, bruto.notas !== undefined, bruto.pausa !== undefined].filter(Boolean).length;
    if (formas !== 1) {
      por({
        codigo: 'CAMPO_EM_FALTA',
        evento: numero,
        mensagem: `Evento ${numero}: indica só uma forma, \`nota\`, \`notas\` ou \`pausa\`.`,
      });
      return;
    }

    if (bruto.pausa !== undefined) {
      if (typeof bruto.pausa !== 'number' || !Number.isFinite(bruto.pausa) || bruto.pausa < 0.0625 || bruto.pausa > 32) {
        por({
          codigo: 'DURACAO_INVALIDA',
          evento: numero,
          mensagem: `Evento ${numero}: \`pausa\` tem de estar entre 0,0625 e 32 tempos.`,
        });
        return;
      }
      eventos.push({ numero, tipo: 'pausa', duracao: bruto.pausa, rotulo: null, grau: null, notas: [] });
      return;
    }

    if (bruto.duracao === undefined) {
      por({ codigo: 'CAMPO_EM_FALTA', evento: numero, mensagem: `O evento ${numero} não tem \`duracao\` (em tempos).` });
    } else if (typeof bruto.duracao !== 'number' || !Number.isFinite(bruto.duracao) || bruto.duracao < 0.0625 || bruto.duracao > 32) {
      por({
        codigo: 'DURACAO_INVALIDA',
        evento: numero,
        mensagem: `Evento ${numero}: \`duracao\` tem de estar entre 0,0625 e 32 tempos.`,
      });
    }

    let rotulo: string | null = null;
    if (bruto.rotulo !== undefined) {
      if (typeof bruto.rotulo !== 'string') {
        por({ codigo: 'CAMPO_DESCONHECIDO', evento: numero, mensagem: `Evento ${numero}: \`rotulo\` tem de ser texto.` });
      } else {
        rotulo = bruto.rotulo.slice(0, 24);
        if (bruto.rotulo.length > 24) avisos.push(`Evento ${numero}: o \`rotulo\` foi cortado a 24 caracteres.`);
      }
    }

    const tokens: unknown[] | null = bruto.nota !== undefined ? [bruto.nota] : Array.isArray(bruto.notas) ? bruto.notas : null;
    if (!tokens) {
      por({ codigo: 'CAMPO_EM_FALTA', evento: numero, mensagem: `Evento ${numero}: \`notas\` tem de ser uma lista.` });
      return;
    }
    if (tokens.length === 0) {
      por({ codigo: 'CAMPO_EM_FALTA', evento: numero, mensagem: `Evento ${numero}: a lista \`notas\` está vazia.` });
      return;
    }

    const umaNota = bruto.nota !== undefined;
    let grau: number | null = null;
    if (bruto.grau !== undefined) {
      if (!umaNota && tokens.length > 1) {
        avisos.push(`Evento ${numero}: \`grau\` foi ignorado (num acorde a cor segue o papel de cada nota).`);
      } else if (!Number.isInteger(bruto.grau) || (bruto.grau as number) < 1 || (bruto.grau as number) > 7) {
        avisos.push(`Evento ${numero}: \`grau\` foi ignorado (tem de ser um inteiro de 1 a 7).`);
      } else grau = bruto.grau as number;
    }

    if (desc && tokens.length > desc.max_notas_grupo) {
      const msg =
        desc.id === 'guitarra'
          ? `Evento ${numero}: a guitarra só tem 6 cordas, e o grupo tem ${tokens.length} notas.`
          : `Evento ${numero}: o teclado aceita no máximo 8 notas por grupo, e o grupo tem ${tokens.length} notas.`;
      por({ codigo: 'DEMASIADAS_NOTAS', evento: numero, mensagem: msg });
    }

    const noTeclado = desc?.id === 'teclado';
    if (noTeclado && (bruto.corda !== undefined || bruto.casa !== undefined || tokens.some((t) => eObjeto(t) && (t.corda !== undefined || t.casa !== undefined)))) {
      avisos.push(`Evento ${numero}: \`corda\` e \`casa\` foram ignorados (o teclado não os usa).`);
    }

    const notas: NotaResolvida[] = [];
    let incompletas = false;
    const comPosicao: boolean[] = [];

    tokens.forEach((token) => {
      let texto: unknown;
      let corda: number | undefined;
      let casa: number | undefined;
      if (typeof token === 'string') {
        texto = token;
        if (umaNota) {
          if ((bruto.corda === undefined) !== (bruto.casa === undefined)) incompletas = true;
          if (!noTeclado && bruto.corda !== undefined && bruto.casa !== undefined) {
            corda = bruto.corda as number;
            casa = bruto.casa as number;
          }
        }
        comPosicao.push(false);
      } else if (eObjeto(token) && typeof token.nota === 'string') {
        for (const chave of Object.keys(token)) {
          if (!CAMPOS_NOTA.has(chave)) {
            por({
              codigo: 'CAMPO_DESCONHECIDO',
              evento: numero,
              mensagem: `Evento ${numero}: campo \`${chave}\` não existe numa nota.`,
            });
          }
        }
        texto = token.nota;
        const temCorda = token.corda !== undefined;
        const temCasa = token.casa !== undefined;
        if (temCorda !== temCasa) incompletas = true;
        comPosicao.push(temCorda && temCasa);
        if (!noTeclado && temCorda && temCasa) {
          corda = token.corda as number;
          casa = token.casa as number;
        }
      } else {
        por({
          codigo: 'NOTA_INVALIDA',
          evento: numero,
          mensagem: `Evento ${numero}: há uma nota que não é texto nem objeto \`{nota}\`. Exemplo: \`E4\`.`,
        });
        return;
      }

      const analisada = analisarNota(String(texto));
      if (!analisada) {
        por({
          codigo: 'NOTA_INVALIDA',
          evento: numero,
          nota: String(texto),
          mensagem: `Evento ${numero}: \`${String(texto)}\` não é uma nota válida. Escreve letra A–G em maiúscula, alteração opcional (#, b) e oitava 0–8. Exemplo: \`E4\`.`,
        });
        return;
      }

      if (desc && (analisada.midi < desc.midi_min || analisada.midi > desc.midi_max)) {
        const sugestao = sugerirOitava(analisada, desc.midi_min, desc.midi_max);
        const acima = analisada.midi > desc.midi_max;
        const extremo = acima
          ? desc.id === 'guitarra'
            ? 'acima da nota mais aguda da guitarra (D6, corda 1 casa 22)'
            : 'acima da nota mais aguda do teclado (C8, tecla 88)'
          : desc.id === 'guitarra'
            ? 'abaixo da nota mais grave da guitarra (E2, corda 6 solta)'
            : 'abaixo da nota mais grave do teclado (A0, tecla 1)';
        const exemplo = sugestao ? `, por exemplo \`${sugestao}\`` : '';
        const ouTeclado = desc.id === 'guitarra' && acima ? ', ou toca no teclado' : '';
        por({
          codigo: 'FORA_DA_GAMA',
          evento: numero,
          nota: analisada.escrita,
          sugestao,
          mensagem: `Evento ${numero}: \`${analisada.escrita}\` (MIDI ${analisada.midi}) está ${extremo}. Usa outra oitava${exemplo}${ouTeclado}. Nada foi tocado.`,
        });
      }

      if (corda !== undefined && casa !== undefined) {
        if (!Number.isInteger(corda) || !Number.isInteger(casa) || corda < 1 || corda > 6 || casa < 0 || casa > 22) {
          por({
            codigo: 'POSICAO_INCOERENTE',
            evento: numero,
            nota: analisada.escrita,
            mensagem: `Evento ${numero}: \`corda\` tem de estar entre 1 e 6 e \`casa\` entre 0 e 22.`,
          });
        } else if (midiNaCasa(corda, casa) !== analisada.midi) {
          por(mensagemPosicaoIncoerente(numero, analisada.escrita, corda, casa, analisada.midi));
        }
      }

      notas.push({
        escrita: analisada.escrita,
        midi: analisada.midi,
        freq: frequencia(analisada.midi),
        soa_como: soaComo(analisada),
        corda,
        casa,
      });
    });

    if (!noTeclado && (incompletas || (comPosicao.some(Boolean) && comPosicao.some((v) => !v) && bruto.notas !== undefined))) {
      por({
        codigo: 'POSICAO_INCOMPLETA',
        evento: numero,
        mensagem: `Evento ${numero}: indica \`corda\` e \`casa\` juntas, em todas as notas do acorde ou em nenhuma.`,
      });
    }

    const vistas = new Map<number, string>();
    for (const n of notas) {
      const anterior = vistas.get(n.midi);
      if (anterior) {
        por({
          codigo: 'NOTA_REPETIDA',
          evento: numero,
          nota: n.escrita,
          mensagem: `Evento ${numero}: \`${anterior}\` e \`${n.escrita}\` são a mesma tecla. Mantém só uma.`,
        });
      } else vistas.set(n.midi, n.escrita);
    }

    if (!noTeclado) {
      const porCorda = new Map<number, string>();
      for (const n of notas) {
        if (n.corda == null) continue;
        const anterior = porCorda.get(n.corda);
        if (anterior) {
          por({
            codigo: 'CORDA_REPETIDA',
            evento: numero,
            mensagem: `Evento ${numero}: as notas \`${anterior}\` e \`${n.escrita}\` estão ambas na corda ${n.corda}.`,
          });
        } else porCorda.set(n.corda, n.escrita);
      }
    }

    const duracao = typeof bruto.duracao === 'number' && bruto.duracao >= 0.0625 && bruto.duracao <= 32 ? bruto.duracao : 1;
    eventos.push({
      numero,
      tipo: umaNota ? 'nota' : 'notas',
      duracao,
      rotulo,
      grau,
      notas,
    });
  });

  if (tempo >= 20 && tempo <= 240) {
    const segundos = eventos.reduce((s, e) => s + e.duracao, 0) * (60 / tempo);
    if (segundos > 120 + 1e-6) {
      por({
        codigo: 'DURACAO_TOTAL_EXCEDIDA',
        mensagem: 'Máximo de 64 eventos e 120 s por comando. Divide em dois comandos.',
      });
    }
  }

  if (!inst || erros.length) return falha(erros);

  const colocado = inst.posicionar(eventos, { posicao });
  for (const e of colocado.erros) por(e);
  if (erros.length) return falha(erros);

  return sucesso(inst.descrever().id, titulo, tempo, eventos, colocado.refs, avisos, inst);
}

function falha(erros: ErroTradutor[]): Resultado {
  return { ok: false, erros: erros.slice(0, MAX_ERROS) };
}

function sucesso(
  instrumento: string,
  titulo: string | null,
  tempo: number,
  eventos: EventoResolvido[],
  refs: (RefPosicao | null)[][],
  avisos: string[],
  inst: NonNullable<ReturnType<typeof obterInstrumento>>,
): Resultado {
  let t = 0;
  const motor: NotaMotor[] = [];
  const visuais: EventoVisual[] = [];
  const pulsos: { t_ms: number; acao: 'playNote' }[] = [];
  const posicoes: string[] = [];
  const todas: RefPosicao[] = [];

  for (let i = 0; i < eventos.length; i++) {
    const ev = eventos[i];
    const dur_ms = Math.round((ev.duracao * 60_000) / tempo);
    if (ev.tipo !== 'pausa') {
      const funcoes =
        ev.notas.length === 1
          ? [ev.grau != null ? funcaoDeGrau(ev.grau) : 'fundamental']
          : funcoesDoAcorde(ev.notas.map((n) => n.midi));
      const notasVis: NotaVisual[] = ev.notas.map((n, ni) => {
        const ref = refs[i][ni];
        if (!ref) throw new Error('posição em falta');
        todas.push(ref);
        const visual: NotaVisual = {
          escrita: n.escrita,
          soa_como: n.soa_como,
          midi: n.midi,
          funcao: funcoes[ni] ?? 'fundamental',
        };
        if (ref.tecla != null) {
          visual.tecla = ref.tecla;
          posicoes.push(n.escrita);
          motor.push({ evento: ev.numero, t_ms: t, dur_ms, midi: n.midi, freq_hz: n.freq, vel: 0.8, ref: { tecla: ref.tecla } });
        } else {
          visual.corda = ref.corda;
          visual.casa = ref.casa;
          posicoes.push(`${n.escrita}[${ref.corda}/${ref.casa}]`);
          motor.push({
            evento: ev.numero,
            t_ms: t,
            dur_ms,
            midi: n.midi,
            freq_hz: n.freq,
            vel: 0.8,
            ref: { corda: ref.corda as number, casa: ref.casa as number },
          });
        }
        return visual;
      });
      visuais.push({ evento: ev.numero, t_ms: t, dur_ms, rotulo: ev.rotulo, notas: notasVis });
      pulsos.push({ t_ms: t, acao: 'playNote' });
    }
    t += dur_ms;
  }

  const janela = inst.janela(todas);
  const palavra = eventos.length === 1 ? 'evento' : 'eventos';
  const onde =
    instrumento === 'guitarra' && 'casa_inicio' in janela
      ? `casas ${janela.casa_inicio}–${janela.casa_fim}`
      : 'tecla_inicio' in janela
        ? `teclas ${janela.tecla_inicio}–${janela.tecla_fim}`
        : instrumento;
  const pacote: Pacote = {
    versao: 1,
    instrumento,
    titulo,
    tempo_bpm: tempo,
    duracao_total_ms: t,
    motor: { notas: motor },
    visual:
      instrumento === 'guitarra' && 'casa_inicio' in janela
        ? {
            tipo: 'guitarra',
            cordas: AFINACAO.map((midi, i) => ({ corda: i + 1, midi_solta: midi })),
            trastes: 22,
            minimapa: { trastes: 22, janela },
            eventos: visuais,
          }
        : {
            tipo: 'teclado',
            minimapa: { teclas: 88, janela: janela as { tecla_inicio: number; tecla_fim: number } },
            eventos: visuais,
          },
    esfera: { pulsos, fim_ms: t },
  };

  return {
    ok: true,
    resumo: `${eventos.length} ${palavra}, ${segundosPt(t)} s, ${instrumento}, ${onde}`,
    posicoes,
    avisos,
    pacote,
  };
}
