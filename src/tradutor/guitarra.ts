import type { ErroTradutor, EventoResolvido, JanelaGuitarra, RefPosicao, TradutorInstrumento } from './tipos.js';
import { nomeQueSoa } from './notas.js';

export const AFINACAO = [64, 59, 55, 50, 45, 40];

export interface Casa {
  s: number;
  f: number;
}

export function midiNaCasa(corda: number, casa: number): number {
  return AFINACAO[corda - 1] + casa;
}

function opcoes(midi: number, lim?: (s: number, f: number) => boolean): Casa[] {
  const o: Casa[] = [];
  for (let s = 1; s <= 6; s++) {
    const f = midi - AFINACAO[s - 1];
    if (f < 0 || f > 22) continue;
    if (lim && !lim(s, f)) continue;
    o.push({ s, f });
  }
  return o.sort((a, b) => a.f - b.f || b.s - a.s);
}

export function limitePosicao(p: number): (s: number, f: number) => boolean {
  return (_s, f) => (f === 0 ? p === 1 : f >= p && f <= p + 4);
}

export function posicaoAcorde(midis: number[], lim?: (s: number, f: number) => boolean): Casa[] | null {
  let best: Casa[] | null = null;
  let bc = 1e18;
  const cur: Casa[] = [];
  const rec = (i: number, last: number) => {
    if (i === midis.length) {
      const fr = cur.map((x) => x.f);
      const ft = fr.filter((f) => f > 0);
      const span = ft.length ? Math.max(...ft) - Math.min(...ft) : 0;
      const ss = cur.map((x) => x.s);
      const gaps = Math.max(...ss) - Math.min(...ss) + 1 - cur.length;
      if (span > 4) return;
      const c = gaps * 1000 + Math.max(...fr) * 10 + span + fr.reduce((a, b) => a + b, 0) * 0.001;
      if (c < bc - 1e-9) {
        bc = c;
        best = cur.map((x) => ({ ...x }));
      }
      return;
    }
    for (const o of opcoes(midis[i], lim)) {
      if (i > 0 && o.s >= last) continue;
      cur.push(o);
      rec(i + 1, o.s);
      cur.pop();
    }
  };
  rec(0, 99);
  return best;
}

export function posicaoSequencia(midis: number[], lims: (((s: number, f: number) => boolean) | undefined)[]): Casa[] | null {
  const L = midis.map((m, i) => opcoes(m, lims[i]));
  if (L.some((x) => !x.length)) return null;
  let prev = L[0].map((o) => ({ o, c: 0.1 * o.f, bp: -1 }));
  const layers = [prev];
  for (let i = 1; i < L.length; i++) {
    const cur = L[i].map((o) => {
      let b = 1e18;
      let bp = -1;
      prev.forEach((p, j) => {
        const c = p.c + Math.abs(p.o.f - o.f) + (p.o.s !== o.s ? 1 : 0);
        if (c < b - 1e-9) {
          b = c;
          bp = j;
        }
      });
      return { o, c: b + 0.1 * o.f, bp };
    });
    layers.push(cur);
    prev = cur;
  }
  let bi = 0;
  prev.forEach((p, j) => {
    if (p.c < prev[bi].c - 1e-9) bi = j;
  });
  const path: Casa[] = [];
  let j = bi;
  for (let i = layers.length - 1; i >= 0; i--) {
    path.unshift(layers[i][j].o);
    j = layers[i][j].bp;
  }
  return path;
}

export function janelaGuitarra(casas: { f: number }[]): JanelaGuitarra {
  const fr = casas.map((p) => p.f);
  const ft = fr.filter((f) => f > 0);
  const aberta = fr.includes(0);
  if (!ft.length) return { posicao: 1, casa_inicio: 1, casa_fim: 5, mostrar_corda_solta: true };
  const fmin = Math.min(...ft);
  const fmax = Math.max(...ft);
  let ini = aberta || fmin <= 2 ? 1 : fmin;
  let fim = Math.max(fmax, ini + 4);
  if (fim > 22) {
    fim = 22;
    ini = Math.min(ini, 18);
  }
  return { posicao: ini, casa_inicio: ini, casa_fim: fim, mostrar_corda_solta: aberta };
}

function sugerirCasa(midi: number, corda: number): string {
  const casa = midi - AFINACAO[corda - 1];
  if (casa >= 0 && casa <= 22) return `corda ${corda} casa ${casa}`;
  const todas = opcoes(midi);
  if (!todas.length) return 'outra corda';
  const preferida = todas.find((c) => c.s === corda) ?? todas[0];
  return `corda ${preferida.s} casa ${preferida.f}`;
}

export const guitarra: TradutorInstrumento = {
  descrever() {
    return {
      id: 'guitarra',
      nome_pt: 'Guitarra',
      midi_min: 40,
      midi_max: 86,
      max_notas_grupo: 6,
      tipo_visual: 'guitarra',
      dicas: ['corda', 'casa', 'posicao'],
    };
  },
  posicionar(eventos, dicas) {
    const erros: ErroTradutor[] = [];
    const refs: (RefPosicao | null)[][] = eventos.map(() => []);
    const limJanela = dicas.posicao != null ? limitePosicao(dicas.posicao) : undefined;

    type Passo = { ei: number; ni: number; midi: number; lim?: (s: number, f: number) => boolean };
    let corrida: Passo[] = [];

    const falhaNota = (ev: EventoResolvido, escrita: string) => {
      const p = dicas.posicao;
      erros.push({
        codigo: 'POSICAO_IMPOSSIVEL',
        evento: ev.numero,
        nota: escrita,
        mensagem: `Com \`posicao\` ${p}, a nota \`${escrita}\` (evento ${ev.numero}) não cabe nas casas ${p}–${(p ?? 0) + 4}. Escolhe outra posição ou retira \`posicao\`.`,
      });
    };

    const fecharCorrida = () => {
      if (!corrida.length) return;
      const caminho = posicaoSequencia(
        corrida.map((p) => p.midi),
        corrida.map((p) => p.lim),
      );
      if (!caminho) {
        const antes = erros.length;
        for (const passo of corrida) {
          const ev = eventos[passo.ei];
          const nota = ev.notas[passo.ni];
          if (!opcoes(passo.midi, passo.lim).length) falhaNota(ev, nota.escrita);
        }
        if (erros.length === antes) {
          const ev = eventos[corrida[0].ei];
          erros.push({
            codigo: 'POSICAO_IMPOSSIVEL',
            evento: ev.numero,
            mensagem: 'Não há caminho de dedilhação para estas notas. Retira `posicao` ou força `corda` e `casa`.',
          });
        }
      } else {
        corrida.forEach((passo, k) => {
          const casa = caminho[k];
          refs[passo.ei][passo.ni] = { corda: casa.s, casa: casa.f };
        });
      }
      corrida = [];
    };

    eventos.forEach((ev, ei) => {
      if (ev.tipo === 'pausa') return;
      if (ev.tipo === 'notas' && ev.notas.length > 1) {
        fecharCorrida();
        const forcadas = ev.notas.every((n) => n.corda != null && n.casa != null);
        if (forcadas) {
          ev.notas.forEach((n, ni) => {
            if (limJanela && !limJanela(n.corda!, n.casa!)) falhaNota(ev, n.escrita);
            refs[ei][ni] = { corda: n.corda, casa: n.casa };
          });
          return;
        }
        const ordem = ev.notas.map((n, i) => ({ i, midi: n.midi })).sort((a, b) => a.midi - b.midi);
        const forma = posicaoAcorde(
          ordem.map((o) => o.midi),
          limJanela,
        );
        if (!forma) {
          const semLugar = ev.notas.find((n) => limJanela && !opcoes(n.midi, limJanela).length);
          if (semLugar && dicas.posicao != null) falhaNota(ev, semLugar.escrita);
          else {
          erros.push(mensagemAcordeImpossivel(ev.numero));
          }
          return;
        }
        ordem.forEach((o, k) => {
          refs[ei][o.i] = { corda: forma[k].s, casa: forma[k].f };
        });
        return;
      }
      ev.notas.forEach((n, ni) => {
        let lim = limJanela;
        if (n.corda != null && n.casa != null) {
          const forca = (s: number, f: number) => s === n.corda && f === n.casa;
          lim = limJanela ? (s, f) => forca(s, f) && limJanela(s, f) : forca;
        }
        corrida.push({ ei, ni, midi: n.midi, lim });
      });
    });
    fecharCorrida();
    return { erros, refs };
  },
  janela(refs: RefPosicao[]): JanelaGuitarra {
    const casas = refs.filter((r) => r.casa != null).map((r) => ({ f: r.casa as number }));
    if (!casas.length) return { posicao: 1, casa_inicio: 1, casa_fim: 5, mostrar_corda_solta: false };
    return janelaGuitarra(casas);
  },
};

function mensagemAcordeImpossivel(evento: number): ErroTradutor {
  return {
    codigo: 'ACORDE_IMPOSSIVEL',
    evento,
    mensagem: `Evento ${evento}: não há forma tocável na guitarra para estas notas (abertura superior a 5 casas). Usa menos notas, outra oitava, forma forçada com \`corda\`/\`casa\`, ou toca no teclado.`,
  };
}

export function mensagemPosicaoIncoerente(
  evento: number,
  escrita: string,
  corda: number,
  casa: number,
  midiPedido: number,
): ErroTradutor {
  const soa = nomeQueSoa(midiNaCasa(corda, casa), true);
  const dica = sugerirCasa(midiPedido, corda);
  return {
    codigo: 'POSICAO_INCOERENTE',
    evento,
    nota: escrita,
    mensagem: `Evento ${evento}: na corda ${corda}, casa ${casa}, soa \`${soa}\` e não \`${escrita}\`. Para \`${escrita}\` usa ${dica}.`,
  };
}

