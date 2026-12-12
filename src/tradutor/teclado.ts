import type {
  ErroTradutor,
  EventoResolvido,
  JanelaTeclado,
  RefPosicao,
  TradutorInstrumento,
} from './tipos.js';

const LARGURAS = [24, 36, 48, 60, 72, 84];

export function janelaTeclado(lo: number, hi: number): JanelaTeclado {
  const need = hi - lo + 1;
  let W = 24;
  while (W < need && W < 88) W += 12;
  if (W >= 88 || !LARGURAS.includes(W)) {
    return { tecla_inicio: 1, tecla_fim: 88 };
  }
  const cands: number[] = [];
  for (let s = 21; s + W - 1 <= 108; s++) {
    if ((s % 12 === 0 || s === 21) && s <= lo && s + W - 1 >= hi) cands.push(s);
  }
  const centro = (lo + hi) / 2;
  cands.sort((a, b) => Math.abs(a + W / 2 - centro) - Math.abs(b + W / 2 - centro));
  const s = cands.length ? cands[0] : Math.max(21, Math.min(lo, 108 - W + 1));
  return { tecla_inicio: s - 20, tecla_fim: s + W - 1 - 20 };
}

export const teclado: TradutorInstrumento = {
  descrever() {
    return {
      id: 'teclado',
      nome_pt: 'Teclado',
      midi_min: 21,
      midi_max: 108,
      max_notas_grupo: 8,
      tipo_visual: 'teclado',
      dicas: [],
    };
  },
  posicionar(eventos) {
    const erros: ErroTradutor[] = [];
    const refs = eventos.map((ev) => {
      if (ev.tipo === 'pausa') return [];
      return ev.notas.map((n) => ({ tecla: n.midi - 20 }));
    });
    return { erros, refs };
  },
  janela(refs: RefPosicao[]): JanelaTeclado {
    const teclas = refs.map((r) => r.tecla).filter((t): t is number => t != null);
    if (!teclas.length) return { tecla_inicio: 40, tecla_fim: 63 };
    const midis = teclas.map((t) => t + 20);
    return janelaTeclado(Math.min(...midis), Math.max(...midis));
  },
};

export function refsPlanos(eventos: EventoResolvido[], refs: (RefPosicao | null)[][]): RefPosicao[] {
  const saida: RefPosicao[] = [];
  eventos.forEach((ev, i) => {
    if (ev.tipo === 'pausa') return;
    for (const r of refs[i] ?? []) if (r) saida.push(r);
  });
  return saida;
}
