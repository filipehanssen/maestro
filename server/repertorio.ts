import { existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { identidadeEfetiva, validarContexto, type ContextoEditavel } from './contexto-editavel.js';
import { raizProjeto } from './env.js';

export type TipoItem = 'topico' | 'tonalidade';

export interface ItemBase {
  tipo: TipoItem;
  id: string;
  titulo: string;
  conteudo: string;
}

export interface Extra extends ItemBase {}

export interface RegraLixo {
  id: string;
  texto: string;
  avancada: boolean;
  /** aula = regras de aula; tocar = regras de tocar. */
  origem?: 'aula' | 'tocar';
  em?: string;
}

export interface ItemLixo {
  tipo: TipoItem;
  id: string;
  titulo: string;
  conteudo: string;
  origem: 'material' | 'personalizado';
  ativo: boolean;
  em?: string;
}

export interface FerramentasPainel {
  teclado: boolean;
  guitarra: boolean;
  repertorio: boolean;
  tradutor: boolean;
  exercicios: boolean;
}

export interface PainelMaestro {
  /** Texto único de comportamento. null = ainda não gravado nesta forma. */
  comportamento: string | null;
  jeito: string;
  manual: string;
  quando: Record<string, string>;
  capacidade: {
    regras: string[];
    teclado: string;
    guitarra: string;
    acenderTeclado: boolean;
    mostrarDigitacao: boolean;
    nomes: 'do-re-mi' | 'c-d-e';
    indice: string;
    consulta: string;
    tonalidades: string;
    tradutor: string;
    fala: string;
  };
  avancado: {
    maxNotas: number;
    duracao: number;
    andamento: 'muito-lento' | 'lento' | 'moderado';
    idioma: 'pt-PT' | 'pt-BR' | 'en';
    memoria: number;
    ferramentas: FerramentasPainel;
  };
}

export interface Lixeira {
  regras: RegraLixo[];
  itens: ItemLixo[];
}

export interface TecnicoEditavel {
  regrasTocar: string | null;
  descricaoTocar: string | null;
  descricaoConsultar: string | null;
}

export interface EstadoAdmin {
  desativados: { topicos: string[]; tonalidades: string[] };
  extras: Extra[];
  /** Cópias editáveis de itens do material. O .md original não muda. */
  copias: Extra[];
  /** Quem é o Maestro e as regras de ensino. Ausente = texto de fábrica. */
  contexto?: ContextoEditavel;
  /** O que foi apagado e ainda pode voltar. */
  lixeira: Lixeira;
  /** Textos técnicos do tocar. Null = texto de fábrica. */
  tecnico: TecnicoEditavel;
  /** Sobreposição do painel. Ausente = comportamento de fábrica. */
  painel?: PainelMaestro | null;
  /** Último resultado do botão Estudar (o que o Maestro entendeu). */
  estudo?: EstudoMaestro | null;
}

export interface EstudoMaestro {
  texto: string;
  modo: 'estudo' | 'resumo';
  em: string;
  assuntos: number;
  tonalidades: number;
  /** Quando este estudo foi consolidado na personalidade. */
  consolidadoEm: string | null;
}

export interface ItemRepertorio extends ItemBase {
  origem: 'material' | 'personalizado';
  ativo: boolean;
}

export interface Repertorio {
  /** Secções dos ficheiros .md (só leitura). */
  base: ItemBase[];
  /** Alterações feitas na página /admin (retirados e blocos personalizados). */
  estado: EstadoAdmin;
  caminhoEstado: string | null;
  /** Caracteres dos dois ficheiros .md completos. */
  caracteresTotais: number;
  /** Índice curto, só com os itens ativos. É o que vai no prompt fixo. */
  indiceTexto: string;
}

export interface PedidoConsulta {
  topico?: string;
  tonalidade?: string;
}

export type ResultadoConsulta =
  | { ok: true; blocos: ItemBase[]; caracteres: number; tokensEstimados: number }
  | {
      ok: false;
      erro: string;
      topicosDisponiveis: string[];
      tonalidadesDisponiveis: string[];
      caracteres: number;
      tokensEstimados: number;
    };

export type Resultado = { ok: true } | { ok: false; erro: string };

export const LIMITES = { id: 40, titulo: 120, conteudo: 20000, extras: 50 };
const ID_VALIDO = /^[A-Za-z0-9][A-Za-z0-9_#-]*$/;
const CERCA = '\x60\x60\x60';
const NOTAS_PT: Record<string, string> = { 'Dó': 'C', 'Ré': 'D', Mi: 'E', 'Fá': 'F', Sol: 'G', 'Lá': 'A', Si: 'B' };
const TOPICOS_ID: Record<string, string> = {
  '0': 'como_usar',
  '1': 'notas',
  '2': 'tom_semitom',
  '3': 'cromatica',
  '4': 'escala_maior',
  '5': 'tonalidades_maior',
  '6': 'graus',
  '7': 'modos',
  '8': 'menor_natural',
  '8.1': 'menor_harmonica',
  '8.2': 'menor_melodica',
  '9': 'triades',
  '10': 'campo_harmonico',
  '11': 'como_responder',
};

export function estimarTokens(caracteres: number): number {
  return Math.ceil(caracteres / 4);
}

function semAcentos(t: string): string {
  return t.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
}

function slug(t: string): string {
  return semAcentos(t).toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '') || 'seccao';
}

function dividirSeccoes(md: string): { titulo: string; texto: string }[] {
  const seccoes: { titulo: string; texto: string }[] = [];
  let atual: { titulo: string; linhas: string[] } | null = null;
  let codigo = false;
  const fechar = () => {
    if (atual) seccoes.push({ titulo: atual.titulo, texto: atual.linhas.join('\n').trim() });
  };
  for (const linha of md.split(/\r?\n/)) {
    if (linha.trimStart().startsWith(CERCA)) codigo = !codigo;
    if (!codigo && linha.startsWith('## ')) {
      fechar();
      atual = { titulo: linha.slice(3).trim(), linhas: [linha] };
      continue;
    }
    if (atual) atual.linhas.push(linha);
  }
  fechar();
  return seccoes;
}

function identificarTopico(titulo: string): { id: string; titulo: string } | null {
  if (/^pontos\s+para/i.test(titulo)) return null;
  const m = titulo.match(/^(\d+(?:\.\d+)?)\.?\s+(.*)$/);
  if (m) return { id: TOPICOS_ID[m[1]] ?? slug(m[2]), titulo: m[2].trim() };
  return { id: slug(titulo), titulo };
}

function identificarTonalidade(titulo: string): { id: string; titulo: string } {
  const m = titulo.match(/\(([^)]+)\)\s*$/);
  const dentro = m ? m[1].trim() : '';
  if (/^os\s+\d+\s+modos/i.test(titulo)) return { id: 'modos_' + (NOTAS_PT[dentro] ?? slug(dentro)), titulo };
  if (m) return { id: dentro, titulo: titulo.replace(/\s*\([^)]*\)\s*$/, '').trim() };
  return { id: slug(titulo), titulo };
}

function chave(tipo: TipoItem, id: string): string {
  return tipo + ':' + id.toLowerCase();
}

export function validarExtra(rep: Pick<Repertorio, 'base' | 'estado'>, e: unknown): { ok: true; extra: Extra } | { ok: false; erro: string } {
  if (!e || typeof e !== 'object') return { ok: false, erro: 'Pedido inválido.' };
  const o = e as Record<string, unknown>;
  if (o.tipo !== 'topico' && o.tipo !== 'tonalidade') return { ok: false, erro: 'Tipo deve ser "topico" ou "tonalidade".' };
  const tipo: TipoItem = o.tipo;
  const id = typeof o.id === 'string' ? o.id.trim() : '';
  const titulo = typeof o.titulo === 'string' ? o.titulo.trim() : '';
  const conteudo = typeof o.conteudo === 'string' ? o.conteudo.replace(/\r\n/g, '\n').trim() : '';
  if (!id || id.length > LIMITES.id || !ID_VALIDO.test(id)) {
    return { ok: false, erro: 'Id inválido: usa letras, números, _ , - ou # (máx. ' + LIMITES.id + ' caracteres, a começar por letra ou número).' };
  }
  if (!titulo || titulo.length > LIMITES.titulo || /[\r\n]/.test(titulo)) {
    return { ok: false, erro: 'Título obrigatório, numa só linha, até ' + LIMITES.titulo + ' caracteres.' };
  }
  if (!conteudo) return { ok: false, erro: 'O conteúdo não pode estar vazio.' };
  if (conteudo.length > LIMITES.conteudo) return { ok: false, erro: 'Conteúdo demasiado grande (máx. ' + LIMITES.conteudo + ' caracteres).' };
  const existe = [...rep.base, ...rep.estado.extras].some((i) => chave(i.tipo, i.id) === chave(tipo, id));
  if (existe) return { ok: false, erro: 'Já existe um item com o id "' + id + '" neste tipo.' };
  return { ok: true, extra: { tipo, id, titulo, conteudo } };
}

function lixeiraVazia(): Lixeira {
  return { regras: [], itens: [] };
}

function tecnicoVazio(): TecnicoEditavel {
  return { regrasTocar: null, descricaoTocar: null, descricaoConsultar: null };
}

export function garantirEstado(estado: EstadoAdmin): EstadoAdmin {
  if (!estado.desativados) estado.desativados = { topicos: [], tonalidades: [] };
  if (!Array.isArray(estado.desativados.topicos)) estado.desativados.topicos = [];
  if (!Array.isArray(estado.desativados.tonalidades)) estado.desativados.tonalidades = [];
  if (!Array.isArray(estado.extras)) estado.extras = [];
  if (!Array.isArray(estado.copias)) estado.copias = [];
  estado.lixeira = normalizarLixeira(estado.lixeira);
  estado.tecnico = normalizarTecnico(estado.tecnico);
  estado.painel = normalizarPainel(estado.painel);
  estado.estudo = normalizarEstudo(estado.estudo);
  return estado;
}

export function normalizarEstudo(bruto: unknown): EstudoMaestro | null {
  if (!bruto || typeof bruto !== 'object') return null;
  const o = bruto as Record<string, unknown>;
  const texto = typeof o.texto === 'string' ? o.texto.replace(/\r\n/g, '\n').trim().slice(0, 8000) : '';
  if (!texto) return null;
  const em = typeof o.em === 'string' && o.em.length <= 40 ? o.em : new Date(0).toISOString();
  const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v >= 0 ? Math.round(v) : 0);
  return {
    texto,
    modo: o.modo === 'estudo' ? 'estudo' : 'resumo',
    em,
    assuntos: num(o.assuntos),
    tonalidades: num(o.tonalidades),
    consolidadoEm: typeof o.consolidadoEm === 'string' && o.consolidadoEm.length <= 40 ? o.consolidadoEm : null,
  };
}

function normalizarLixeira(bruto: unknown): Lixeira {
  const o = bruto && typeof bruto === 'object' ? (bruto as { regras?: unknown; itens?: unknown }) : {};
  const regras: RegraLixo[] = [];
  if (Array.isArray(o.regras)) {
    for (const item of o.regras) {
      if (!item || typeof item !== 'object' || regras.length >= 40) continue;
      const r = item as { id?: unknown; texto?: unknown; avancada?: unknown; origem?: unknown; em?: unknown };
      const texto = typeof r.texto === 'string' ? r.texto.replace(/\r\n/g, '\n').trim() : '';
      if (!texto || texto.length > 2000) continue;
      let id = typeof r.id === 'string' ? r.id.trim() : '';
      if (!id || id.length > 40 || !/^[A-Za-z0-9][A-Za-z0-9_-]*$/.test(id)) id = 'lixo-' + (regras.length + 1);
      const em = typeof r.em === 'string' && r.em.length <= 40 ? r.em : undefined;
      regras.push({ id, texto, avancada: r.avancada === true, origem: r.origem === 'tocar' ? 'tocar' : 'aula', ...(em ? { em } : {}) });
    }
  }
  const itens: ItemLixo[] = [];
  if (Array.isArray(o.itens)) {
    for (const item of o.itens) {
      if (!item || typeof item !== 'object' || itens.length >= 80) continue;
      const r = item as Record<string, unknown>;
      if (r.tipo !== 'topico' && r.tipo !== 'tonalidade') continue;
      const id = typeof r.id === 'string' ? r.id.trim() : '';
      const titulo = typeof r.titulo === 'string' ? r.titulo.trim() : '';
      const conteudo = typeof r.conteudo === 'string' ? r.conteudo.replace(/\r\n/g, '\n').trim() : '';
      if (!id || !titulo || !conteudo || titulo.length > LIMITES.titulo || conteudo.length > 200000) continue;
      const em = typeof r.em === 'string' && r.em.length <= 40 ? r.em : undefined;
      itens.push({
        tipo: r.tipo,
        id,
        titulo,
        conteudo,
        origem: r.origem === 'personalizado' ? 'personalizado' : 'material',
        ativo: r.ativo !== false,
        ...(em ? { em } : {}),
      });
    }
  }
  return { regras, itens };
}

function normalizarTecnico(bruto: unknown): TecnicoEditavel {
  const o = bruto && typeof bruto === 'object' ? (bruto as Record<string, unknown>) : {};
  const ler = (v: unknown) => (typeof v === 'string' && v.trim() && v.trim().length <= 8000 ? v.replace(/\r\n/g, '\n').trim() : null);
  return { regrasTocar: ler(o.regrasTocar), descricaoTocar: ler(o.descricaoTocar), descricaoConsultar: ler(o.descricaoConsultar) };
}

function estadoVazio(): EstadoAdmin {
  return { desativados: { topicos: [], tonalidades: [] }, extras: [], copias: [], lixeira: lixeiraVazia(), tecnico: tecnicoVazio() };
}

function lerEstado(caminho: string | null, base: ItemBase[]): EstadoAdmin {
  const estado = estadoVazio();
  if (!caminho || !existsSync(caminho)) return estado;
  let bruto: unknown;
  try {
    bruto = JSON.parse(readFileSync(caminho, 'utf8'));
  } catch {
    console.log('repertorio-admin.json ilegível: a ignorar.');
    return estado;
  }
  if (!bruto || typeof bruto !== 'object') return estado;
  const o = bruto as {
    desativados?: { topicos?: unknown; tonalidades?: unknown };
    extras?: unknown;
    copias?: unknown;
    contexto?: unknown;
  };
  const textos = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : []);
  estado.desativados.topicos = textos(o.desativados?.topicos);
  estado.desativados.tonalidades = textos(o.desativados?.tonalidades);
  if (Array.isArray(o.extras)) {
    const parcial = { base, estado: estadoVazio() };
    for (const bruta of o.extras) {
      const v = validarExtra(parcial, bruta);
      if (v.ok && parcial.estado.extras.length < LIMITES.extras) parcial.estado.extras.push(v.extra);
    }
    estado.extras = parcial.estado.extras;
  }
  if (Array.isArray(o.copias)) {
    for (const bruta of o.copias) {
      if (!bruta || typeof bruta !== 'object') continue;
      const c = bruta as Record<string, unknown>;
      if (c.tipo !== 'topico' && c.tipo !== 'tonalidade') continue;
      const id = typeof c.id === 'string' ? c.id.trim() : '';
      const titulo = typeof c.titulo === 'string' ? c.titulo.trim() : '';
      const conteudo = typeof c.conteudo === 'string' ? c.conteudo.replace(/\r\n/g, '\n').trim() : '';
      if (!base.some((i) => i.tipo === c.tipo && i.id === id)) continue;
      if (!titulo || titulo.length > LIMITES.titulo || /[\r\n]/.test(titulo)) continue;
      if (!conteudo || conteudo.length > LIMITES.conteudo) continue;
      estado.copias.push({ tipo: c.tipo, id, titulo, conteudo });
    }
  }
  const ctx = validarContexto(o.contexto);
  if (ctx.ok) estado.contexto = ctx.contexto;
  estado.lixeira = normalizarLixeira((o as { lixeira?: unknown }).lixeira);
  estado.tecnico = normalizarTecnico((o as { tecnico?: unknown }).tecnico);
  estado.painel = normalizarPainel((o as { painel?: unknown }).painel);
  estado.estudo = normalizarEstudo((o as { estudo?: unknown }).estudo);
  return estado;
}

export function carregarRepertorio(opcoes: { pasta?: string; caminhoEstado?: string | null } = {}): Repertorio {
  const pasta = opcoes.pasta ?? path.resolve(raizProjeto(), '..');
  const um = readFileSync(path.join(pasta, '01-material-pedagogico.md'), 'utf8');
  const dois = readFileSync(path.join(pasta, '02-demonstracoes.md'), 'utf8');
  const base: ItemBase[] = [];
  const usados = new Set<string>();
  const juntar = (tipo: TipoItem, ident: { id: string; titulo: string }, conteudo: string) => {
    let id = ident.id;
    let n = 2;
    while (usados.has(chave(tipo, id))) id = ident.id + '_' + n++;
    usados.add(chave(tipo, id));
    base.push({ tipo, id, titulo: ident.titulo, conteudo });
  };
  for (const s of dividirSeccoes(um)) {
    const ident = identificarTopico(s.titulo);
    if (ident) juntar('topico', ident, s.texto);
  }
  for (const s of dividirSeccoes(dois)) juntar('tonalidade', identificarTonalidade(s.titulo), s.texto);
  const caminhoEstado =
    opcoes.caminhoEstado === undefined ? path.join(raizProjeto(), 'repertorio-admin.json') : opcoes.caminhoEstado;
  const rep: Repertorio = {
    base,
    estado: lerEstado(caminhoEstado, base),
    caminhoEstado,
    caracteresTotais: um.length + dois.length,
    indiceTexto: '',
  };
  recalcular(rep);
  return rep;
}

export function itensRepertorio(rep: Repertorio): ItemRepertorio[] {
  const desativado = (i: ItemBase) =>
    (i.tipo === 'topico' ? rep.estado.desativados.topicos : rep.estado.desativados.tonalidades).includes(i.id);
  const copiaDe = (i: ItemBase) => rep.estado.copias.find((c) => c.tipo === i.tipo && c.id === i.id);
  return [
    ...rep.base.map((i) => {
      const copia = copiaDe(i);
      const visivel = copia ? { ...i, titulo: copia.titulo, conteudo: copia.conteudo } : i;
      return { ...visivel, origem: 'material' as const, ativo: !desativado(i) };
    }),
    ...rep.estado.extras.map((i) => ({ ...i, origem: 'personalizado' as const, ativo: !desativado(i) })),
  ];
}

function gerarIndice(rep: Repertorio): string {
  const ativos = itensRepertorio(rep).filter((i) => i.ativo);
  const linhas = (tipo: TipoItem) => {
    const l = ativos.filter((i) => i.tipo === tipo).map((i) => '- ' + i.id + ': ' + i.titulo);
    return l.length ? l.join('\n') : '- (nenhum disponível)';
  };
  return 'Tópicos (parâmetro "topico"):\n' + linhas('topico') + '\nTonalidades e modos (parâmetro "tonalidade"):\n' + linhas('tonalidade');
}

export function recalcular(rep: Repertorio): void {
  rep.indiceTexto = gerarIndice(rep);
}

function procurar(rep: Repertorio, tipo: TipoItem, id: string): ItemRepertorio | undefined {
  const k = chave(tipo, id.trim());
  return itensRepertorio(rep).find((i) => chave(i.tipo, i.id) === k);
}

export function consultarRepertorio(rep: Repertorio, pedido: PedidoConsulta): ResultadoConsulta {
  const itens = itensRepertorio(rep).filter((i) => i.ativo);
  const falha = (erro: string): ResultadoConsulta => ({
    ok: false,
    erro,
    topicosDisponiveis: itens.filter((i) => i.tipo === 'topico').map((i) => i.id),
    tonalidadesDisponiveis: itens.filter((i) => i.tipo === 'tonalidade').map((i) => i.id),
    caracteres: erro.length,
    tokensEstimados: estimarTokens(erro.length),
  });
  const topico = typeof pedido?.topico === 'string' ? pedido.topico.trim() : '';
  const tonalidade = typeof pedido?.tonalidade === 'string' ? pedido.tonalidade.trim() : '';
  if (!topico && !tonalidade) return falha('Indica topico e/ou tonalidade. Usa só os ids disponíveis.');
  const blocos: ItemBase[] = [];
  for (const [tipo, id] of [['topico', topico], ['tonalidade', tonalidade]] as [TipoItem, string][]) {
    if (!id) continue;
    const item = procurar(rep, tipo, id);
    if (!item) return falha((tipo === 'topico' ? 'Tópico' : 'Tonalidade') + ' "' + id + '" não existe.');
    if (!item.ativo) return falha((tipo === 'topico' ? 'Tópico' : 'Tonalidade') + ' "' + item.id + '" foi retirado do repertório.');
    const nota = rep.estado.painel?.quando?.[chave(item.tipo, item.id)];
    const conteudo = nota ? item.conteudo + '\n\nQuando consultar: ' + nota : item.conteudo;
    blocos.push({ tipo: item.tipo, id: item.id, titulo: item.titulo, conteudo });
  }
  const caracteres = blocos.reduce((n, b) => n + b.conteudo.length, 0);
  return { ok: true, blocos, caracteres, tokensEstimados: estimarTokens(caracteres) };
}

function persistir(rep: Repertorio, estado: EstadoAdmin): Resultado {
  if (!rep.caminhoEstado) return { ok: true };
  try {
    const tmp = rep.caminhoEstado + '.tmp';
    writeFileSync(tmp, JSON.stringify(estado, null, 2) + '\n', 'utf8');
    renameSync(tmp, rep.caminhoEstado);
    return { ok: true };
  } catch {
    return { ok: false, erro: 'Não consegui gravar repertorio-admin.json. Nada foi alterado.' };
  }
}

export function aplicarEstado(rep: Repertorio, estado: EstadoAdmin): Resultado {
  return aplicar(rep, estado);
}

function aplicar(rep: Repertorio, estado: EstadoAdmin): Resultado {
  garantirEstado(estado);
  const gravado = persistir(rep, estado);
  if (!gravado.ok) return gravado;
  rep.estado = estado;
  recalcular(rep);
  return { ok: true };
}

export function definirAtivo(rep: Repertorio, tipo: unknown, id: unknown, ativo: unknown): Resultado {
  if (tipo !== 'topico' && tipo !== 'tonalidade') return { ok: false, erro: 'Tipo deve ser "topico" ou "tonalidade".' };
  if (typeof id !== 'string' || typeof ativo !== 'boolean') return { ok: false, erro: 'Indica id (texto) e ativo (true/false).' };
  const item = procurar(rep, tipo, id);
  if (!item) return { ok: false, erro: 'Item "' + id + '" não existe.' };
  const estado = structuredClone(rep.estado);
  const lista = tipo === 'topico' ? estado.desativados.topicos : estado.desativados.tonalidades;
  const sem = lista.filter((x) => x !== item.id);
  const nova = ativo ? sem : [...sem, item.id];
  if (tipo === 'topico') estado.desativados.topicos = nova;
  else estado.desativados.tonalidades = nova;
  return aplicar(rep, estado);
}

export function adicionarExtra(rep: Repertorio, pedido: unknown): Resultado {
  if (rep.estado.extras.length >= LIMITES.extras) return { ok: false, erro: 'Limite de ' + LIMITES.extras + ' blocos personalizados atingido.' };
  const v = validarExtra(rep, pedido);
  if (!v.ok) return v;
  const estado = structuredClone(rep.estado);
  estado.extras.push(v.extra);
  return aplicar(rep, estado);
}

export function editarExtra(rep: Repertorio, tipo: unknown, id: unknown, titulo: unknown, conteudo: unknown): Resultado {
  if (tipo !== 'topico' && tipo !== 'tonalidade') return { ok: false, erro: 'Tipo deve ser "topico" ou "tonalidade".' };
  if (typeof id !== 'string') return { ok: false, erro: 'Id inválido.' };
  const tit = typeof titulo === 'string' ? titulo.trim() : '';
  const cont = typeof conteudo === 'string' ? conteudo.replace(/\r\n/g, '\n').trim() : '';
  if (!tit || tit.length > LIMITES.titulo || /[\r\n]/.test(tit)) return { ok: false, erro: 'Título obrigatório, numa só linha, até ' + LIMITES.titulo + ' caracteres.' };
  if (!cont) return { ok: false, erro: 'O conteúdo não pode estar vazio.' };
  if (cont.length > LIMITES.conteudo) return { ok: false, erro: 'Conteúdo demasiado grande (máx. ' + LIMITES.conteudo + ' caracteres).' };
  if (tituloRepetido(rep, tipo, tit, id.trim())) return { ok: false, erro: 'Já existe um item com este título neste tipo.' };
  const estado = structuredClone(rep.estado);
  const alvo = estado.extras.find((e) => e.tipo === tipo && chave(e.tipo, e.id) === chave(tipo, id.trim()));
  if (!alvo) return { ok: false, erro: 'Só se editam itens criados por si. O material original usa uma cópia.' };
  alvo.titulo = tit;
  alvo.conteudo = cont;
  return aplicar(rep, estado);
}

export function removerExtra(rep: Repertorio, tipo: unknown, id: unknown): Resultado {
  if (tipo !== 'topico' && tipo !== 'tonalidade') return { ok: false, erro: 'Tipo deve ser "topico" ou "tonalidade".' };
  if (typeof id !== 'string') return { ok: false, erro: 'Id inválido.' };
  const k = chave(tipo, id.trim());
  if (rep.base.some((i) => chave(i.tipo, i.id) === k)) {
    return { ok: false, erro: 'Só se apagam blocos personalizados. Para um item do material usa "Retirar".' };
  }
  const estado = structuredClone(rep.estado);
  const alvo = estado.extras.find((e) => chave(e.tipo, e.id) === k);
  if (!alvo) return { ok: false, erro: 'Bloco personalizado "' + id + '" não existe.' };
  estado.extras = estado.extras.filter((e) => e !== alvo);
  estado.desativados.topicos = estado.desativados.topicos.filter((x) => !(tipo === 'topico' && x === alvo.id));
  estado.desativados.tonalidades = estado.desativados.tonalidades.filter((x) => !(tipo === 'tonalidade' && x === alvo.id));
  return aplicar(rep, estado);
}

function textoCurto(v: unknown, max: number): string | null {
  if (typeof v !== 'string') return null;
  const t = v.trim();
  if (!t || t.length > max || /[\r\n]/.test(t)) return null;
  return t;
}

export function tituloRepetido(rep: Repertorio, tipo: TipoItem, titulo: string, exceptoId?: string): boolean {
  const alvo = titulo.trim().toLowerCase();
  return itensRepertorio(rep).some((i) => i.tipo === tipo && i.id !== exceptoId && i.titulo.trim().toLowerCase() === alvo);
}

export function gerarIdUnico(rep: Repertorio, tipo: TipoItem, titulo: string): string {
  let baseId = semAcentos(titulo).replace(/[^A-Za-z0-9_#-]+/g, '_').replace(/^_+|_+$/g, '').slice(0, LIMITES.id);
  if (!baseId || !/^[A-Za-z0-9]/.test(baseId)) baseId = ('item_' + baseId).slice(0, LIMITES.id);
  let id = baseId;
  let n = 2;
  const ocupado = (candidato: string) =>
    [...rep.base, ...rep.estado.extras, ...rep.estado.copias, ...(rep.estado.lixeira?.itens ?? [])].some((i) => i.tipo === tipo && chave(i.tipo, i.id) === chave(tipo, candidato));
  while (ocupado(id)) {
    const sufixo = '_' + n++;
    id = (baseId.slice(0, LIMITES.id - sufixo.length) + sufixo).slice(0, LIMITES.id);
  }
  return id;
}

export function gravarCopia(rep: Repertorio, tipo: unknown, id: unknown, titulo: unknown, conteudo: unknown): Resultado {
  if (tipo !== 'topico' && tipo !== 'tonalidade') return { ok: false, erro: 'Tipo deve ser "topico" ou "tonalidade".' };
  if (typeof id !== 'string') return { ok: false, erro: 'Id inválido.' };
  const base = rep.base.find((i) => i.tipo === tipo && chave(i.tipo, i.id) === chave(tipo, id.trim()));
  if (!base) return { ok: false, erro: 'Só o material original ganha uma cópia editável.' };
  const tit = textoCurto(titulo, LIMITES.titulo);
  if (!tit) return { ok: false, erro: 'Título obrigatório, numa só linha, até ' + LIMITES.titulo + ' caracteres.' };
  const cont = typeof conteudo === 'string' ? conteudo.replace(/\r\n/g, '\n').trim() : '';
  if (!cont) return { ok: false, erro: 'O conteúdo não pode estar vazio.' };
  if (cont.length > LIMITES.conteudo) return { ok: false, erro: 'Conteúdo demasiado grande (máx. ' + LIMITES.conteudo + ' caracteres).' };
  if (tituloRepetido(rep, tipo, tit, base.id)) return { ok: false, erro: 'Já existe um item com este título neste tipo.' };
  const estado = structuredClone(rep.estado);
  estado.copias = estado.copias.filter((c) => !(c.tipo === tipo && c.id === base.id));
  estado.copias.push({ tipo, id: base.id, titulo: tit, conteudo: cont });
  return aplicar(rep, estado);
}

export function removerCopia(rep: Repertorio, tipo: unknown, id: unknown): Resultado {
  if (tipo !== 'topico' && tipo !== 'tonalidade') return { ok: false, erro: 'Tipo deve ser "topico" ou "tonalidade".' };
  if (typeof id !== 'string') return { ok: false, erro: 'Id inválido.' };
  const estado = structuredClone(rep.estado);
  const antes = estado.copias.length;
  estado.copias = estado.copias.filter((c) => !(c.tipo === tipo && chave(c.tipo, c.id) === chave(tipo, id.trim())));
  if (estado.copias.length === antes) return { ok: false, erro: 'Este item não tem cópia editável.' };
  return aplicar(rep, estado);
}

export function guardarContexto(rep: Repertorio, contexto: ContextoEditavel, regrasLixo?: unknown): Resultado {
  const estado = structuredClone(rep.estado);
  estado.contexto = contexto;
  if (regrasLixo !== undefined) {
    garantirEstado(estado);
    estado.lixeira.regras = normalizarLixeira({ regras: regrasLixo, itens: [] }).regras;
  }
  return aplicar(rep, estado);
}

export function estaNaLixeira(rep: Repertorio, tipo: TipoItem, id: string): boolean {
  const lista = rep.estado.lixeira?.itens ?? [];
  return lista.some((i) => i.tipo === tipo && chave(i.tipo, i.id) === chave(tipo, id));
}

export function enviarParaLixeira(rep: Repertorio, tipo: unknown, id: unknown): Resultado {
  if (tipo !== 'topico' && tipo !== 'tonalidade') return { ok: false, erro: 'Tipo deve ser "topico" ou "tonalidade".' };
  if (typeof id !== 'string') return { ok: false, erro: 'Id inválido.' };
  const item = procurar(rep, tipo, id);
  if (!item) return { ok: false, erro: 'Item "' + id + '" não existe.' };
  if (estaNaLixeira(rep, item.tipo, item.id)) return { ok: false, erro: 'Este item já está na lixeira.' };
  const estado = structuredClone(rep.estado);
  garantirEstado(estado);
  estado.lixeira.itens.push({
    tipo: item.tipo,
    id: item.id,
    titulo: item.titulo,
    conteudo: item.conteudo,
    origem: item.origem === 'personalizado' ? 'personalizado' : 'material',
    ativo: item.ativo,
  });
  if (estado.lixeira.itens.length > 80) estado.lixeira.itens = estado.lixeira.itens.slice(-80);
  if (item.origem === 'personalizado') {
    estado.extras = estado.extras.filter((e) => !(e.tipo === item.tipo && e.id === item.id));
    estado.desativados.topicos = estado.desativados.topicos.filter((x) => !(item.tipo === 'topico' && x === item.id));
    estado.desativados.tonalidades = estado.desativados.tonalidades.filter((x) => !(item.tipo === 'tonalidade' && x === item.id));
  } else {
    const lista = item.tipo === 'topico' ? estado.desativados.topicos : estado.desativados.tonalidades;
    if (!lista.includes(item.id)) {
      if (item.tipo === 'topico') estado.desativados.topicos = [...lista, item.id];
      else estado.desativados.tonalidades = [...lista, item.id];
    }
  }
  return aplicar(rep, estado);
}

export function restaurarDaLixeira(rep: Repertorio, tipo: unknown, id: unknown): Resultado {
  if (tipo !== 'topico' && tipo !== 'tonalidade') return { ok: false, erro: 'Tipo deve ser "topico" ou "tonalidade".' };
  if (typeof id !== 'string') return { ok: false, erro: 'Id inválido.' };
  const estado = structuredClone(rep.estado);
  garantirEstado(estado);
  const k = chave(tipo, id.trim());
  const alvo = estado.lixeira.itens.find((i) => chave(i.tipo, i.id) === k);
  if (!alvo) return { ok: false, erro: 'Este item não está na lixeira.' };
  if (alvo.origem === 'personalizado') {
    if (estado.extras.length >= LIMITES.extras) return { ok: false, erro: 'Limite de ' + LIMITES.extras + ' blocos personalizados atingido.' };
    const ocupado = [...rep.base, ...estado.extras].some((i) => chave(i.tipo, i.id) === k);
    if (ocupado) return { ok: false, erro: 'Já existe um item com o id "' + alvo.id + '" neste tipo.' };
    estado.extras.push({ tipo: alvo.tipo, id: alvo.id, titulo: alvo.titulo, conteudo: alvo.conteudo });
  }
  const lista = alvo.tipo === 'topico' ? estado.desativados.topicos : estado.desativados.tonalidades;
  const sem = lista.filter((x) => x !== alvo.id);
  const nova = alvo.ativo ? sem : [...sem, alvo.id];
  if (alvo.tipo === 'topico') estado.desativados.topicos = nova;
  else estado.desativados.tonalidades = nova;
  estado.lixeira.itens = estado.lixeira.itens.filter((i) => i !== alvo);
  return aplicar(rep, estado);
}

export function guardarTecnico(
  rep: Repertorio,
  tecnico: { regrasTocar: string | null; descricaoTocar: string | null; descricaoConsultar: string | null },
): Resultado {
  const estado = structuredClone(rep.estado);
  garantirEstado(estado);
  estado.tecnico = normalizarTecnico(tecnico);
  return aplicar(rep, estado);
}

export function descricaoConsultarPadrao(): string {
  return 'Consulta o repertório didático sob demanda. Devolve só a secção pedida. Usa antes de tocar uma tonalidade ou modo (para copiar oitavas, corda e casa exactas, sem adivinhar) e quando precisares de detalhes pedagógicos exactos. Usa só os ids do índice. Pede o mínimo: um tópico e/ou uma tonalidade.';
}

export function painelFabrica(): PainelMaestro {
  return {
    comportamento: null,
    jeito: '',
    manual: '',
    quando: {},
    capacidade: {
      regras: [
        'Acende as notas no teclado musical enquanto falas.',
        'Na guitarra, copia corda e casa do repertório.',
        'Consulta o repertório só quando a pergunta precisa.',
        'Os acordes tocam as notas ao mesmo tempo.',
      ],
      teclado: '',
      guitarra: '',
      acenderTeclado: true,
      mostrarDigitacao: true,
      nomes: 'do-re-mi',
      indice: '',
      consulta: '',
      tonalidades: '',
      tradutor: '',
      fala: '',
    },
    avancado: {
      maxNotas: 8,
      duracao: 20,
      andamento: 'moderado',
      idioma: 'pt-PT',
      memoria: 12,
      ferramentas: { teclado: true, guitarra: true, repertorio: true, tradutor: true, exercicios: true },
    },
  };
}

function textoLivre(v: unknown, max: number): string {
  if (typeof v !== 'string') return '';
  return v.replace(/\r\n/g, '\n').trim().slice(0, max);
}

export function normalizarPainel(bruto: unknown): PainelMaestro | null {
  if (!bruto || typeof bruto !== 'object') return null;
  const f = painelFabrica();
  const o = bruto as { comportamento?: unknown; jeito?: unknown; manual?: unknown; quando?: unknown; capacidade?: unknown; avancado?: unknown };
  const cap = o.capacidade && typeof o.capacidade === 'object' ? (o.capacidade as Record<string, unknown>) : {};
  const av = o.avancado && typeof o.avancado === 'object' ? (o.avancado as Record<string, unknown>) : {};
  const fer = av.ferramentas && typeof av.ferramentas === 'object' ? (av.ferramentas as Record<string, unknown>) : {};
  const regras = Array.isArray(cap.regras)
    ? cap.regras.filter((x): x is string => typeof x === 'string').map((x) => x.trim()).filter(Boolean).slice(0, 40)
    : f.capacidade.regras;
  const quando: Record<string, string> = {};
  if (o.quando && typeof o.quando === 'object') {
    for (const [k, v] of Object.entries(o.quando as Record<string, unknown>)) {
      if (typeof v !== 'string' || !k || k.length > 80) continue;
      const t = v.trim();
      if (t && t.length <= 500) quando[k] = t;
    }
  }
  const num = (v: unknown, min: number, max: number, base: number) => {
    const n = typeof v === 'number' ? v : Number(v);
    if (!Number.isFinite(n)) return base;
    return Math.max(min, Math.min(max, Math.round(n)));
  };
  const andamento = av.andamento === 'muito-lento' || av.andamento === 'lento' || av.andamento === 'moderado' ? av.andamento : f.avancado.andamento;
  const idioma = av.idioma === 'pt-BR' || av.idioma === 'en' || av.idioma === 'pt-PT' ? av.idioma : f.avancado.idioma;
  const comportamento = o.comportamento == null ? null : textoLivre(o.comportamento, 8000);
  const painel: PainelMaestro = {
    comportamento,
    jeito: textoLivre(o.jeito, 4000),
    manual: textoLivre(o.manual, 4000),
    quando,
    capacidade: {
      regras,
      teclado: textoLivre(cap.teclado, 2000),
      guitarra: textoLivre(cap.guitarra, 2000),
      acenderTeclado: cap.acenderTeclado !== false,
      mostrarDigitacao: cap.mostrarDigitacao !== false,
      nomes: cap.nomes === 'c-d-e' ? 'c-d-e' : 'do-re-mi',
      indice: textoLivre(cap.indice, 2000),
      consulta: textoLivre(cap.consulta, 2000),
      tonalidades: textoLivre(cap.tonalidades, 2000),
      tradutor: textoLivre(cap.tradutor, 2000),
      fala: textoLivre(cap.fala, 2000),
    },
    avancado: {
      maxNotas: num(av.maxNotas, 1, 8, f.avancado.maxNotas),
      duracao: num(av.duracao, 2, 20, f.avancado.duracao),
      andamento,
      idioma,
      memoria: num(av.memoria, 0, 40, f.avancado.memoria),
      ferramentas: {
        teclado: fer.teclado !== false,
        guitarra: fer.guitarra !== false,
        repertorio: fer.repertorio !== false,
        tradutor: fer.tradutor !== false,
        exercicios: fer.exercicios !== false,
      },
    },
  };
  return JSON.stringify(painel) === JSON.stringify(f) ? null : painel;
}

export function painelEfetivo(rep: Pick<Repertorio, 'estado'>): PainelMaestro {
  return rep.estado.painel ?? painelFabrica();
}

export function limiteMemoria(rep: Pick<Repertorio, 'estado'>): number {
  return painelEfetivo(rep).avancado.memoria;
}

export function ferramentasAtivas(rep: Pick<Repertorio, 'estado'>): { tocar: boolean; consultar: boolean } {
  const f = painelEfetivo(rep).avancado.ferramentas;
  return { tocar: (f.teclado || f.guitarra) && f.tradutor, consultar: f.repertorio };
}

function linhasComportamento(rep: Pick<Repertorio, 'estado'>): string[] {
  const p = rep.estado.painel;
  if (!p) return [];
  const f = painelFabrica();
  const linhas: string[] = [];
  if (p.jeito) linhas.push('Jeito de dar aulas:\n' + p.jeito);
  if (p.manual) linhas.push('Manual de execução e consulta:\n' + p.manual);
  if (JSON.stringify(p.capacidade.regras) !== JSON.stringify(f.capacidade.regras) && p.capacidade.regras.length) {
    linhas.push('Regras de tocar e consultar definidas pelo professor:\n' + p.capacidade.regras.map((r) => '- ' + r).join('\n'));
  }
  const textos: [string, string][] = [
    ['Teclado musical', p.capacidade.teclado],
    ['Guitarra', p.capacidade.guitarra],
    ['Como usar o índice', p.capacidade.indice],
    ['Quando consultar', p.capacidade.consulta],
    ['Tonalidades', p.capacidade.tonalidades],
    ['Tradutor', p.capacidade.tradutor],
    ['Como terminar', p.capacidade.fala],
  ];
  for (const [rotulo, valor] of textos) if (valor) linhas.push(rotulo + ': ' + valor);
  if (!p.capacidade.acenderTeclado) linhas.push('Não acendas as teclas do teclado musical.');
  if (!p.capacidade.mostrarDigitacao) linhas.push('Não mostres a digitação na guitarra.');
  if (p.capacidade.nomes === 'c-d-e') linhas.push('Diz os nomes das notas como C, D, E.');
  return linhas;
}

function linhasOperacao(rep: Pick<Repertorio, 'estado'>): string[] {
  const p = rep.estado.painel;
  if (!p) return [];
  const f = painelFabrica();
  const av = p.avancado;
  const linhas: string[] = [];
  if (av.maxNotas !== f.avancado.maxNotas) linhas.push('Toca no máximo ' + av.maxNotas + ' notas ao mesmo tempo.');
  if (av.duracao !== f.avancado.duracao) linhas.push('Cada demonstração dura no máximo ' + av.duracao + ' segundos.');
  if (av.andamento === 'muito-lento') linhas.push('Toca muito devagar: usa tempo cerca de 40.');
  if (av.andamento === 'lento') linhas.push('Toca devagar: usa tempo cerca de 52.');
  if (!av.ferramentas.teclado) linhas.push('Não uses o teclado musical.');
  if (!av.ferramentas.guitarra) linhas.push('Não uses a guitarra.');
  if (!av.ferramentas.exercicios) linhas.push('Não proponhas um exercício prático no fim da resposta.');
  return linhas;
}

export function textoExtraPainel(rep: Pick<Repertorio, 'estado'>): string {
  return [...linhasComportamento(rep), ...linhasOperacao(rep)].join('\n\n');
}

export function textoOperacional(rep: Pick<Repertorio, 'estado'>): string {
  return linhasOperacao(rep).join('\n\n');
}

/** O que a caixa única mostra. Se ainda não foi gravada, junta o comportamento antigo. */
export function textoComportamentoVisivel(rep: Pick<Repertorio, 'estado'>): string {
  const g = rep.estado.painel?.comportamento;
  if (typeof g === 'string') return g;
  const extra = linhasComportamento(rep).join('\n\n');
  const id = identidadeEfetiva(rep);
  return extra ? id + '\n\n' + extra : id;
}

interface AssuntoRascunho {
  id: string;
  titulo: string;
  conteudo: string;
  ativo: boolean;
  novo: boolean;
}

function lerAssuntos(bruto: unknown): { ok: true; lista: AssuntoRascunho[] } | { ok: false; erro: string } {
  if (!Array.isArray(bruto)) return { ok: false, erro: 'Falta a lista de assuntos.' };
  const lista: AssuntoRascunho[] = [];
  for (const item of bruto) {
    if (!item || typeof item !== 'object') return { ok: false, erro: 'Assunto inválido.' };
    const a = item as Record<string, unknown>;
    const titulo = typeof a.titulo === 'string' ? a.titulo.trim() : '';
    const conteudo = typeof a.conteudo === 'string' ? a.conteudo.replace(/\r\n/g, '\n').trim() : '';
    if (!titulo || titulo.length > LIMITES.titulo || /[\r\n]/.test(titulo)) return { ok: false, erro: 'Título obrigatório, numa só linha, até ' + LIMITES.titulo + ' caracteres.' };
    if (!conteudo) return { ok: false, erro: 'O conteúdo não pode estar vazio.' };
    if (conteudo.length > LIMITES.conteudo) return { ok: false, erro: 'Conteúdo demasiado grande (máx. ' + LIMITES.conteudo + ' caracteres).' };
    lista.push({ id: typeof a.id === 'string' ? a.id.trim() : '', titulo, conteudo, ativo: a.ativo !== false, novo: a.novo === true });
  }
  return { ok: true, lista };
}

function porAtivo(estado: EstadoAdmin, tipo: TipoItem, id: string, ativo: boolean) {
  const lista = tipo === 'topico' ? estado.desativados.topicos : estado.desativados.tonalidades;
  const sem = lista.filter((x) => x !== id);
  const nova = ativo ? sem : [...sem, id];
  if (tipo === 'topico') estado.desativados.topicos = nova;
  else estado.desativados.tonalidades = nova;
}

export function aplicarRascunho(rep: Repertorio, bruto: unknown, instrucoes: string | null): Resultado {
  if (!bruto || typeof bruto !== 'object') return { ok: false, erro: 'Pedido inválido.' };
  const o = bruto as Record<string, unknown>;
  const ctx = validarContexto(o.contexto);
  if (!ctx.ok) return { ok: false, erro: ctx.erro };
  const assuntos = lerAssuntos(o.assuntos);
  if (!assuntos.ok) return assuntos;
  const lixeira = normalizarLixeira(o.lixeira);
  const estado = structuredClone(rep.estado);
  garantirEstado(estado);
  const antiga = estado.lixeira.itens.map((i) => ({ ...i }));

  for (const item of antiga) {
    if (lixeira.itens.some((i) => i.tipo === item.tipo && i.id === item.id)) continue;
    const voltou = assuntos.lista.some((a) => !a.novo && a.id === item.id && item.tipo === 'topico');
    if (!voltou) continue;
    if (item.origem === 'personalizado' && !estado.extras.some((e) => e.tipo === item.tipo && e.id === item.id)) {
      if (estado.extras.length >= LIMITES.extras) return { ok: false, erro: 'Limite de ' + LIMITES.extras + ' blocos personalizados atingido.' };
      estado.extras.push({ tipo: item.tipo, id: item.id, titulo: item.titulo, conteudo: item.conteudo });
    }
    porAtivo(estado, item.tipo, item.id, item.ativo);
  }

  for (const item of lixeira.itens) {
    if (item.origem === 'personalizado') estado.extras = estado.extras.filter((e) => !(e.tipo === item.tipo && e.id === item.id));
    else porAtivo(estado, item.tipo, item.id, false);
  }

  const vista: Repertorio = { ...rep, estado };
  const chavesAssunto = new Set(assuntos.lista.filter((a) => !a.novo).map((a) => chave('topico', a.id)));
  const chavesLixo = new Set(lixeira.itens.filter((i) => i.tipo === 'topico').map((i) => chave(i.tipo, i.id)));
  for (const item of itensRepertorio(vista)) {
    if (item.tipo !== 'topico') continue;
    const k = chave(item.tipo, item.id);
    if (!chavesAssunto.has(k) && !chavesLixo.has(k)) return { ok: false, erro: 'Falta o assunto «' + item.titulo + '» no rascunho.' };
  }

  for (const a of assuntos.lista) {
    if (a.novo) {
      if (estado.extras.length >= LIMITES.extras) return { ok: false, erro: 'Limite de ' + LIMITES.extras + ' blocos personalizados atingido.' };
      if (tituloRepetido(vista, 'topico', a.titulo)) return { ok: false, erro: 'Já existe um item com este título neste tipo.' };
      const id = gerarIdUnico(vista, 'topico', a.titulo);
      estado.extras.push({ tipo: 'topico', id, titulo: a.titulo, conteudo: a.conteudo });
      porAtivo(estado, 'topico', id, a.ativo);
      continue;
    }
    const k = chave('topico', a.id);
    const extra = estado.extras.find((e) => chave(e.tipo, e.id) === k);
    const base = rep.base.find((i) => chave(i.tipo, i.id) === k);
    if (extra) {
      if (tituloRepetido(vista, 'topico', a.titulo, extra.id)) return { ok: false, erro: 'Já existe um item com este título neste tipo.' };
      extra.titulo = a.titulo;
      extra.conteudo = a.conteudo;
    } else if (base) {
      if (tituloRepetido(vista, 'topico', a.titulo, base.id)) return { ok: false, erro: 'Já existe um item com este título neste tipo.' };
      const igual = base.titulo === a.titulo && base.conteudo === a.conteudo;
      estado.copias = estado.copias.filter((c) => chave(c.tipo, c.id) !== k);
      if (!igual) estado.copias.push({ tipo: 'topico', id: base.id, titulo: a.titulo, conteudo: a.conteudo });
    } else if (!lixeira.itens.some((i) => chave(i.tipo, i.id) === k)) {
      return { ok: false, erro: 'Assunto «' + a.titulo + '» não existe.' };
    }
    if (base || extra) porAtivo(estado, 'topico', a.id, a.ativo);
  }

  estado.lixeira = lixeira;
  estado.contexto = ctx.contexto;
  estado.painel = normalizarPainel(o.painel);
  estado.tecnico = { ...estado.tecnico, regrasTocar: instrucoes };
  return aplicar(rep, estado);
}

export function esquemaConsultarRepertorio(rep?: Pick<Repertorio, 'estado'>) {
  const override = rep?.estado?.tecnico?.descricaoConsultar;
  return {
    type: 'function',
    function: {
      name: 'consultar_repertorio',
      description: typeof override === 'string' && override.trim() ? override.trim() : descricaoConsultarPadrao(),
      parameters: {
        type: 'object',
        properties: {
          topico: { type: 'string', description: 'Id do tópico do índice, por exemplo triades ou modos.' },
          tonalidade: { type: 'string', description: 'Id da tonalidade do índice, por exemplo C, F# ou modos_C.' },
        },
      },
    },
  };
}

/** Grava o texto único de comportamento, mantendo o resto do painel. */
export function guardarComportamento(rep: Repertorio, texto: string, consolidadoEm?: string): Resultado {
  const estado = structuredClone(rep.estado);
  garantirEstado(estado);
  estado.painel = normalizarPainel({ ...painelEfetivo(rep), comportamento: texto });
  if (consolidadoEm && estado.estudo) estado.estudo = { ...estado.estudo, consolidadoEm };
  return aplicar(rep, estado);
}

/** Grava o resultado do Estudar no estado, sem criar versão. */
export function guardarEstudo(rep: Repertorio, estudo: EstudoMaestro): Resultado {
  const estado = structuredClone(rep.estado);
  garantirEstado(estado);
  estado.estudo = normalizarEstudo(estudo);
  return aplicar(rep, estado);
}
