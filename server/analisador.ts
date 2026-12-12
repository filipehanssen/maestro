import { contextoDoRepertorio, regraReconhecida, validarContexto } from './contexto-editavel.js';
import { blocosPrompt } from './prompt.js';
import { estimarTokens, itensRepertorio, recalcular, type ItemRepertorio, type Repertorio, type TipoItem } from './repertorio.js';

export type Risco = 'baixo' | 'medio' | 'alto';
export type Gravidade = 'info' | 'atencao' | 'critico';

export interface AnaliseRepeticao {
  risco: Risco;
  motivos: string[];
  formulaOcorrencias: number;
  imperativos: { padrao: string; trecho: string; pertoDaFormula: boolean }[];
  temProtecao: boolean;
  /** Itens do repertório (consultáveis) com imperativos rígidos. Não estão no prompt fixo. */
  fontesConsultaveis: { tipo: string; id: string; titulo: string; trecho: string }[];
}

export interface Lacuna {
  gravidade: Gravidade;
  texto: string;
}

export interface Achado {
  codigo: string;
  gravidade: Gravidade;
  vars: Record<string, string | number>;
}

export interface RascunhoAnalise {
  quem?: string;
  regras?: { id: string; texto: string; avancada?: boolean }[];
  itens?: { tipo: TipoItem; id: string; ativo?: boolean; titulo?: string; conteudo?: string }[];
}

export interface Analise {
  idioma: string;
  instrumento: string;
  dominados: {
    topicos: { ativos: number; total: number; itens: { id: string; titulo: string; origem: string }[] };
    tonalidades: { ativos: number; total: number; itens: { id: string; titulo: string; origem: string }[] };
    maioresAtivas: number;
    maioresDe: number;
    retirados: { tipo: string; id: string; titulo: string }[];
  };
  comoResponde: string[];
  repeticao: AnaliseRepeticao;
  lacunas: { nivel: 'ok' | 'atencao' | 'critico'; itens: Lacuna[] };
  orcamento: {
    caracteresPrompt: number;
    tokensPrompt: number;
    blocos: Record<'identidade' | 'regrasTocar' | 'indiceRepertorio' | 'contextoSessao', { caracteres: number; tokens: number }>;
    caracteresRepertorioAtivo: number;
    tokensRepertorioAtivo: number;
    consultaMaior: { id: string; tokens: number } | null;
    tokensSeTudoNoPrompt: number;
    reducaoPercentual: number;
  };
  resumo: string;
  previsao: string;
  /** Códigos para a interface traduzir. O texto antigo mantém-se. */
  achados: Achado[];
}

export const TONALIDADES_MAIORES = ['C', 'G', 'D', 'A', 'E', 'B', 'F#', 'Db', 'Ab', 'Eb', 'Bb', 'F'];

const NUCLEO: { id: string; rotulo: string; critico?: boolean }[] = [
  { id: 'notas', rotulo: 'As notas' },
  { id: 'tom_semitom', rotulo: 'Tom e semitom' },
  { id: 'escala_maior', rotulo: 'O intervalo da escala maior', critico: true },
  { id: 'tonalidades_maior', rotulo: 'A escala maior nas 12 tonalidades' },
  { id: 'graus', rotulo: 'Os graus da escala' },
];

const GRUPOS: { rotulo: string; topicos: string[]; tonalidades: string[] }[] = [
  { rotulo: 'Modos', topicos: ['modos'], tonalidades: ['modos_C'] },
  { rotulo: 'Escalas menores', topicos: ['menor_natural', 'menor_harmonica', 'menor_melodica'], tonalidades: [] },
  { rotulo: 'Harmonia (tríades e campo harmónico)', topicos: ['triades', 'campo_harmonico'], tonalidades: [] },
];

const FORMULA = /T-T-ST(?:-T-T-T-ST)?/g;
const PROTECAO = /n[aã]o\s+repitas|sem\s+repetir|n[aã]o\s+repit|do\s+not\s+repeat|don'?t\s+repeat/i;
const IMPERATIVOS: { nome: string; re: RegExp }[] = [
  { nome: 'sempre', re: /\bsempre\b/gi },
  { nome: 'obrigatoriamente', re: /obrigatoriamente/gi },
  { nome: 'primeiro vai ao intervalo', re: /primeiro\s+vai\s+ao\s+intervalo/gi },
  { nome: 'em toda a resposta', re: /\bem\s+(?:toda|qualquer)\s+(?:a\s+)?(?:resposta|pergunta)/gi },
  { nome: 'always', re: /\balways\b/gi },
];

function trecho(texto: string, i: number, n: number): string {
  return texto.slice(Math.max(0, i - 40), i + n + 60).replace(/\s+/g, ' ').trim();
}

/** Procura imperativos rígidos e fórmulas repetidas num texto de prompt. Determinístico, sem rede. */
export function analisarRepeticao(texto: string, repertorio?: Repertorio): AnaliseRepeticao {
  const formulas = [...texto.matchAll(FORMULA)].map((m) => m.index ?? 0);
  const imperativos: AnaliseRepeticao['imperativos'] = [];
  for (const { nome, re } of IMPERATIVOS) {
    for (const m of texto.matchAll(re)) {
      const i = m.index ?? 0;
      imperativos.push({ padrao: nome, trecho: trecho(texto, i, m[0].length), pertoDaFormula: formulas.some((f) => Math.abs(f - i) <= 160) });
    }
  }
  const temProtecao = PROTECAO.test(texto);
  const perto = imperativos.filter((i) => i.pertoDaFormula);
  const motivos: string[] = [];
  let risco: Risco = 'baixo';
  const subir = (r: Risco) => {
    const ordem: Risco[] = ['baixo', 'medio', 'alto'];
    if (ordem.indexOf(r) > ordem.indexOf(risco)) risco = r;
  };
  if (perto.length && !temProtecao) {
    subir('alto');
    motivos.push('Imperativo ("' + perto[0].padrao + '") junto da fórmula e sem regra que impeça a repetição: o modelo tende a recitá-la em qualquer pergunta.');
  } else if (perto.length) {
    subir('medio');
    motivos.push('Há imperativo junto da fórmula, mas existe uma regra que impede a repetição.');
  }
  if (formulas.length >= 3) {
    subir('alto');
    motivos.push('A fórmula aparece ' + formulas.length + ' vezes no prompt fixo.');
  } else if (formulas.length === 2) {
    subir('medio');
    motivos.push('A fórmula aparece 2 vezes no prompt fixo.');
  }
  if (formulas.length >= 1 && !temProtecao) {
    subir('medio');
    motivos.push('A fórmula está no prompt, mas não há regra a dizer para não a repetir.');
  }
  if (imperativos.length >= 3) {
    subir('medio');
    motivos.push(imperativos.length + ' imperativos rígidos ("sempre" e semelhantes) no prompt fixo.');
  }
  if (!motivos.length) {
    motivos.push(
      formulas.length
        ? 'A fórmula aparece ' + formulas.length + ' vez no prompt, sem imperativo junto e com regra para não a repetir.'
        : 'O prompt fixo não contém a fórmula nem imperativos rígidos.',
    );
  }
  const fontesConsultaveis: AnaliseRepeticao['fontesConsultaveis'] = [];
  if (repertorio) {
    for (const item of itensRepertorio(repertorio)) {
      if (!item.ativo) continue;
      const m = item.conteudo.match(/primeiro\s+vai\s+ao\s+intervalo|parte\s+sempre/i);
      if (m && m.index !== undefined) fontesConsultaveis.push({ tipo: item.tipo, id: item.id, titulo: item.titulo, trecho: trecho(item.conteudo, m.index, m[0].length) });
    }
    if (fontesConsultaveis.length) {
      motivos.push(
        'Atenção: o item consultável "' + fontesConsultaveis[0].id + '" manda começar pelo intervalo. Se o Maestro o consultar em cada pergunta, a repetição volta. Podes retirá-lo em "Gerenciar repertório".',
      );
    }
  }
  return { risco, motivos, formulaOcorrencias: formulas.length, imperativos, temProtecao, fontesConsultaveis };
}

function ordemGravidade(g: Gravidade): number {
  return g === 'critico' ? 2 : g === 'atencao' ? 1 : 0;
}

export function comRascunho(repertorio: Repertorio, rascunho?: RascunhoAnalise): Repertorio {
  if (!rascunho) return repertorio;
  const clone: Repertorio = { ...repertorio, estado: structuredClone(repertorio.estado), indiceTexto: repertorio.indiceTexto };
  if (!Array.isArray(clone.estado.copias)) clone.estado.copias = [];
  if (typeof rascunho.quem === 'string' || Array.isArray(rascunho.regras)) {
    const atual = contextoDoRepertorio(clone);
    const ctx = validarContexto({ quem: rascunho.quem ?? atual.quem, regras: rascunho.regras ?? atual.regras });
    if (ctx.ok) clone.estado.contexto = ctx.contexto;
  }
  for (const it of rascunho.itens ?? []) {
    if (it.tipo !== 'topico' && it.tipo !== 'tonalidade') continue;
    const item = itensRepertorio(clone).find((i) => i.tipo === it.tipo && i.id === it.id);
    if (!item) continue;
    if (typeof it.ativo === 'boolean') {
      const lista = it.tipo === 'topico' ? clone.estado.desativados.topicos : clone.estado.desativados.tonalidades;
      const sem = lista.filter((x) => x !== item.id);
      const nova = it.ativo ? sem : [...sem, item.id];
      if (it.tipo === 'topico') clone.estado.desativados.topicos = nova;
      else clone.estado.desativados.tonalidades = nova;
    }
    if (item.origem === 'personalizado') {
      const ex = clone.estado.extras.find((e) => e.tipo === it.tipo && e.id === item.id);
      if (ex && typeof it.titulo === 'string' && it.titulo.trim()) ex.titulo = it.titulo.trim();
      if (ex && typeof it.conteudo === 'string' && it.conteudo.trim()) ex.conteudo = it.conteudo;
    } else if (typeof it.titulo === 'string' || typeof it.conteudo === 'string') {
      const base = clone.base.find((b) => b.tipo === it.tipo && b.id === item.id);
      if (!base) continue;
      const anterior = clone.estado.copias.find((c) => c.tipo === it.tipo && c.id === item.id);
      const titulo = typeof it.titulo === 'string' && it.titulo.trim() ? it.titulo.trim() : (anterior?.titulo ?? base.titulo);
      const conteudo = typeof it.conteudo === 'string' && it.conteudo.trim() ? it.conteudo : (anterior?.conteudo ?? base.conteudo);
      clone.estado.copias = clone.estado.copias.filter((c) => !(c.tipo === it.tipo && c.id === item.id));
      if (titulo !== base.titulo || conteudo !== base.conteudo) clone.estado.copias.push({ tipo: it.tipo, id: item.id, titulo, conteudo });
    }
  }
  recalcular(clone);
  return clone;
}

export function analisarContexto(
  repertorio: Repertorio,
  idioma: 'pt-PT' | 'en',
  instrumento: 'teclado' | 'guitarra' | string,
  rascunho?: RascunhoAnalise,
): Analise {
  repertorio = comRascunho(repertorio, rascunho);
  const blocos = blocosPrompt(repertorio, idioma, instrumento);
  const itens = itensRepertorio(repertorio);
  const topicos = itens.filter((i) => i.tipo === 'topico');
  const tonalidades = itens.filter((i) => i.tipo === 'tonalidade');
  const resumoItem = (i: ItemRepertorio) => ({ id: i.id, titulo: i.titulo, origem: i.origem });
  const ativos = (l: ItemRepertorio[]) => l.filter((i) => i.ativo);
  const idsAtivos = new Set(itens.filter((i) => i.ativo).map((i) => i.tipo + ':' + i.id));
  const maioresAtivas = TONALIDADES_MAIORES.filter((k) => idsAtivos.has('tonalidade:' + k));

  // Como o Maestro tende a responder: inferido do texto vivo do prompt.
  const t = blocos.completo;
  const comoResponde: string[] = [];
  comoResponde.push(idioma === 'en' ? 'Responde só em inglês (idioma escolhido), com nomes de notas por extenso.' : /PT-PT/.test(blocos.contextoSessao) ? 'Responde só em português europeu, com as notas por extenso (Dó, Ré, Mi…).' : 'Idioma definido pelo contexto da sessão.');
  if (/frases curtas/i.test(t)) comoResponde.push('Tom simples: frases curtas e um passo de cada vez, com ritmo calmo.');
  if (/demonstra tocando/i.test(t)) comoResponde.push('Demonstra tocando com a ferramenta tocar e depois pergunta o que o aluno ouviu.');
  if (/arpejo/i.test(t)) comoResponde.push('Os acordes soam em bloco, nunca em arpejo.');
  if (/consultar_repertorio/.test(t)) {
    comoResponde.push('Consulta o repertório sob demanda (' + topicos.filter((i) => i.ativo).length + ' tópicos, ' + tonalidades.filter((i) => i.ativo).length + ' tonalidades) em vez de ter tudo no prompt: cada consulta acrescenta só a secção pedida.');
    if (/n[aã]o\s+adivinhes/i.test(t)) comoResponde.push('Antes de tocar uma tonalidade consulta-a para copiar oitavas, corda e casa, sem adivinhar posições.');
  } else {
    comoResponde.push('O prompt não manda consultar o repertório: o Maestro responde só com o que está no prompt fixo.');
  }
  if (/fora de m[uú]sica/i.test(t)) comoResponde.push('Fora de música, volta com simpatia ao tema.');
  if (/n[aã]o\s+repitas\s+a\s+f[oó]rmula/i.test(t)) comoResponde.push('Usa o intervalo da escala maior como princípio de fundo, sem o repetir quando já foi ouvido ou a pergunta é direta.');
  comoResponde.push('Instrumento atual: ' + instrumento + '. ' + (instrumento === 'guitarra' ? 'Na guitarra a resposta depende de corda e casa vindas do repertório.' : 'No teclado copia as oitavas do repertório.'));

  const repeticao = analisarRepeticao(blocos.identidade + '\n\n' + blocos.regrasTocar + '\n\n' + blocos.indiceRepertorio, repertorio);

  // Lacunas de cobertura.
  const lacunas: Lacuna[] = [];
  const achados: Achado[] = [];
  const retiradoTopico = (id: string) => topicos.find((i) => i.id === id && !i.ativo);
  for (const n of NUCLEO) {
    const item = topicos.find((i) => i.id === n.id);
    if (!item) {
      lacunas.push({ gravidade: 'atencao', texto: 'O tópico "' + n.rotulo + '" (' + n.id + ') não existe no repertório.' });
      achados.push({ codigo: 'topico_ausente', gravidade: 'atencao', vars: { titulo: n.rotulo, id: n.id } });
    } else if (retiradoTopico(n.id)) {
      const gravidade = n.critico ? 'critico' : 'atencao';
      lacunas.push({ gravidade, texto: 'Tópico de base retirado: "' + n.rotulo + '" (' + n.id + ').' });
      achados.push({ codigo: 'topico_base_fora', gravidade, vars: { titulo: item.titulo, id: n.id } });
    }
  }
  for (const g of GRUPOS) {
    const alvo = [...g.topicos.map((id) => 'topico:' + id), ...g.tonalidades.map((id) => 'tonalidade:' + id)];
    const faltam = alvo.filter((k) => !idsAtivos.has(k));
    if (faltam.length === alvo.length) {
      lacunas.push({ gravidade: 'atencao', texto: g.rotulo + ': sem nenhum item ativo. O Maestro não terá material para responder.' });
      achados.push({ codigo: 'grupo_vazio', gravidade: 'atencao', vars: { grupo: g.rotulo } });
    } else if (faltam.length) {
      lacunas.push({ gravidade: 'info', texto: g.rotulo + ': parcialmente coberto (em falta: ' + faltam.map((k) => k.split(':')[1]).join(', ') + ').' });
      achados.push({ codigo: 'grupo_parcial', gravidade: 'info', vars: { grupo: g.rotulo, lista: faltam.map((k) => k.split(':')[1]).join(', ') } });
    }
  }
  const faltamMaiores = TONALIDADES_MAIORES.filter((k) => !maioresAtivas.includes(k));
  if (faltamMaiores.length === TONALIDADES_MAIORES.length) {
    lacunas.push({ gravidade: 'critico', texto: 'Nenhuma das 12 tonalidades maiores está ativa: não há posições para copiar.' });
    achados.push({ codigo: 'nenhuma_maior', gravidade: 'critico', vars: {} });
  } else if (faltamMaiores.length) {
    const gravidade = instrumento === 'guitarra' ? 'atencao' : 'info';
    lacunas.push({
      gravidade,
      texto: 'Faltam ' + faltamMaiores.length + ' das 12 tonalidades maiores: ' + faltamMaiores.join(', ') + '.' + (instrumento === 'guitarra' ? ' Na guitarra o Maestro precisa de corda e casa do repertório.' : ''),
    });
    achados.push({ codigo: 'faltam_maiores', gravidade, vars: { n: faltamMaiores.length, lista: faltamMaiores.join(', ') } });
  }
  if (!topicos.some((i) => i.ativo)) {
    lacunas.push({ gravidade: 'critico', texto: 'Nenhum tópico ativo.' });
    achados.push({ codigo: 'nenhum_topico', gravidade: 'critico', vars: {} });
  }
  const tokensPrompt = estimarTokens(blocos.completo.length);
  if (tokensPrompt > 3000) {
    lacunas.push({ gravidade: 'critico', texto: 'Prompt fixo muito grande (~' + tokensPrompt + ' tokens). Lembra-te: o repertório deve ir sob demanda.' });
    achados.push({ codigo: 'prompt_grande', gravidade: 'critico', vars: { n: tokensPrompt } });
  } else if (tokensPrompt > 1500) {
    lacunas.push({ gravidade: 'atencao', texto: 'Prompt fixo acima do recomendado (~' + tokensPrompt + ' tokens; alvo até ~1500).' });
    achados.push({ codigo: 'prompt_acima', gravidade: 'atencao', vars: { n: tokensPrompt } });
  }
  const extras = itens.filter((i) => i.origem === 'personalizado' && i.ativo);
  const extrasTodos = itens.filter((i) => i.origem === 'personalizado');
  if (extrasTodos.length) lacunas.push({ gravidade: 'info', texto: extrasTodos.length + ' bloco(s) personalizado(s) ativo(s) ou guardados: ' + extrasTodos.map((e) => e.id).join(', ') + '.' });
  if (extras.length) achados.push({ codigo: 'personalizado', gravidade: 'info', vars: { n: extras.length } });
  const nivel = lacunas.reduce((n, l) => Math.max(n, ordemGravidade(l.gravidade)), 0);

  // Orçamento de tokens.
  const tam = (s: string) => ({ caracteres: s.length, tokens: estimarTokens(s.length) });
  const ativosItens = itens.filter((i) => i.ativo);
  const caracteresRepertorioAtivo = ativosItens.reduce((n, i) => n + i.conteudo.length, 0);
  const maior = ativosItens.reduce<ItemRepertorio | null>((m, i) => (!m || i.conteudo.length > m.conteudo.length ? i : m), null);
  const tokensSeTudoNoPrompt = tokensPrompt + estimarTokens(caracteresRepertorioAtivo);
  const reducao = tokensSeTudoNoPrompt ? Math.round((1 - tokensPrompt / tokensSeTudoNoPrompt) * 1000) / 10 : 0;

  const retirados = itens.filter((i) => !i.ativo).map((i) => ({ tipo: i.tipo, id: i.id, titulo: i.titulo }));
  const piorGravidade = nivel === 2 ? 'critico' : nivel === 1 ? 'atencao' : 'ok';
  const resumo =
    'Prompt fixo de ~' + tokensPrompt + ' tokens (' + blocos.completo.length + ' caracteres); ' +
    ativos(topicos).length + '/' + topicos.length + ' tópicos e ' + ativos(tonalidades).length + '/' + tonalidades.length + ' tonalidades ativos (' + maioresAtivas.length + '/12 tonalidades maiores). ' +
    'Risco de repetição de fórmulas: ' + repeticao.risco + '. Cobertura: ' + (piorGravidade === 'ok' ? 'sem lacunas relevantes' : piorGravidade === 'atencao' ? 'com pontos de atenção' : 'com lacunas críticas') + '.';
  const previsao =
    (repeticao.risco === 'baixo' ? 'O Maestro deve responder à pergunta feita, sem recitar a fórmula em todas as respostas. ' : repeticao.risco === 'medio' ? 'O Maestro pode repetir a fórmula com alguma frequência. ' : 'O Maestro vai provavelmente repetir a fórmula em quase todas as respostas. ') +
    'Cada consulta custa até ~' + (maior ? estimarTokens(maior.conteudo.length) : 0) + ' tokens além do prompt fixo' +
    (retirados.length ? '; ' + retirados.length + ' item(ns) retirado(s) não podem ser consultados.' : '.');

  const naoLidas = contextoDoRepertorio(repertorio).regras.filter((r) => r.texto.trim() && !regraReconhecida(r.texto));
  if (naoLidas.length) {
    comoResponde.push(
      idioma === 'en'
        ? 'Could not read ' + naoLidas.length + ' rule(s) in the quick check. That does not stop you from saving.'
        : 'Não consegui ler ' + naoLidas.length + ' regra(s) na verificação rápida. Isso não impede de guardar.',
    );
  }

  return {
    idioma,
    instrumento,
    dominados: {
      topicos: { ativos: ativos(topicos).length, total: topicos.length, itens: ativos(topicos).map(resumoItem) },
      tonalidades: { ativos: ativos(tonalidades).length, total: tonalidades.length, itens: ativos(tonalidades).map(resumoItem) },
      maioresAtivas: maioresAtivas.length,
      maioresDe: TONALIDADES_MAIORES.length,
      retirados,
    },
    comoResponde,
    repeticao,
    lacunas: { nivel: piorGravidade, itens: lacunas },
    orcamento: {
      caracteresPrompt: blocos.completo.length,
      tokensPrompt,
      blocos: {
        identidade: tam(blocos.identidade),
        regrasTocar: tam(blocos.regrasTocar),
        indiceRepertorio: tam(blocos.indiceRepertorio),
        contextoSessao: tam(blocos.contextoSessao),
      },
      caracteresRepertorioAtivo,
      tokensRepertorioAtivo: estimarTokens(caracteresRepertorioAtivo),
      consultaMaior: maior ? { id: maior.id, tokens: estimarTokens(maior.conteudo.length) } : null,
      tokensSeTudoNoPrompt,
      reducaoPercentual: reducao,
    },
    resumo,
    previsao,
    achados: [
      ...achados,
      ...achadosRepeticao(repeticao),
      ...contextoDoRepertorio(repertorio).regras
        .map((r, indice) => ({ r, indice }))
        .filter(({ r }) => r.texto.trim() && !regraReconhecida(r.texto))
        .map(({ r, indice }) => ({ codigo: 'regra_nao_reconhecida', gravidade: 'info' as const, vars: { id: r.id, indice, texto: r.texto.slice(0, 80) } })),
    ],
  };
}

function achadosRepeticao(repeticao: AnaliseRepeticao): Achado[] {
  const lista: Achado[] = [];
  if (repeticao.risco === 'alto') lista.push({ codigo: 'repeticao_alta', gravidade: 'atencao', vars: {} });
  else if (repeticao.risco === 'medio') lista.push({ codigo: 'repeticao_media', gravidade: 'info', vars: {} });
  for (const f of repeticao.fontesConsultaveis) {
    lista.push({ codigo: 'fonte_intervalo', gravidade: 'atencao', vars: { titulo: f.titulo, id: f.id, tipo: f.tipo } });
  }
  return lista;
}

