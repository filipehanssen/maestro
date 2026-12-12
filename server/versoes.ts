import { existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import type { ContextoEditavel } from './contexto-editavel.js';
import { contextoDoRepertorio, contextoPadrao } from './contexto-editavel.js';
import { itensRepertorio, type EstadoAdmin, type Repertorio, type TipoItem } from './repertorio.js';

export interface ListasResumo {
  entrou: string[];
  saiu: string[];
  mudou: string[];
}

export type EstadoResumo = 'a_gerar' | 'pronto' | 'falhou' | 'simples' | 'sem_diferencas' | 'a_tentar';

export interface ResumoVersao {
  estado: EstadoResumo;
  pt?: ListasResumo;
  en?: ListasResumo;
  simples: ListasResumo;
  motivo?: string;
}

export interface Versao {
  id: number;
  nome: string | null;
  inicial: boolean;
  entrouEm: string;
  saiuEm: string | null;
  autor: 'admin' | 'teste';
  /** Versão de onde esta foi restaurada, quando for uma restauração. */
  origemId?: number;
  estado: EstadoAdmin;
  resumo: ResumoVersao;
}

export interface LivroVersoes {
  versoes: Versao[];
  proximoId: number;
  resumosDia: string;
  resumosUsados: number;
}

function vazio(): ListasResumo {
  return { entrou: [], saiu: [], mudou: [] };
}

function livroVazio(): LivroVersoes {
  return { versoes: [], proximoId: 1, resumosDia: '', resumosUsados: 0 };
}

export function lerLivro(caminho: string | null): LivroVersoes {
  if (!caminho || !existsSync(caminho)) return livroVazio();
  try {
    const o = JSON.parse(readFileSync(caminho, 'utf8')) as Partial<LivroVersoes>;
    if (!o || !Array.isArray(o.versoes)) return livroVazio();
    return {
      versoes: o.versoes.filter((v) => v && typeof v.id === 'number' && v.estado),
      proximoId: typeof o.proximoId === 'number' ? o.proximoId : 1,
      resumosDia: typeof o.resumosDia === 'string' ? o.resumosDia : '',
      resumosUsados: typeof o.resumosUsados === 'number' ? o.resumosUsados : 0,
    };
  } catch {
    return livroVazio();
  }
}

export function gravarLivro(caminho: string | null, livro: LivroVersoes): boolean {
  if (!caminho) return true;
  try {
    const tmp = caminho + '.tmp';
    writeFileSync(tmp, JSON.stringify(livro) + '\n', 'utf8');
    renameSync(tmp, caminho);
    return true;
  } catch {
    return false;
  }
}

export function emVigor(livro: LivroVersoes): Versao | null {
  return livro.versoes.find((v) => v.saiuEm === null) ?? null;
}

function chaveItem(tipo: TipoItem, id: string) {
  return tipo + ':' + id;
}

function fotoItens(rep: Repertorio) {
  return itensRepertorio(rep).map((i) => ({
    k: chaveItem(i.tipo, i.id),
    titulo: i.titulo,
    conteudo: i.conteudo,
    ativo: i.ativo,
    origem: i.origem,
  }));
}

export function diferencas(antes: Repertorio, depois: Repertorio): ListasResumo {
  const a = new Map(fotoItens(antes).map((i) => [i.k, i]));
  const d = new Map(fotoItens(depois).map((i) => [i.k, i]));
  const entrou: string[] = [];
  const saiu: string[] = [];
  const mudou: string[] = [];
  for (const [k, item] of d) {
    const velho = a.get(k);
    if (!velho) entrou.push(item.titulo);
    else if (!velho.ativo && item.ativo) entrou.push(item.titulo);
    else if (velho.ativo && !item.ativo) saiu.push(item.titulo);
    else if (velho.titulo !== item.titulo || velho.conteudo !== item.conteudo) mudou.push(item.titulo);
  }
  for (const [k, item] of a) if (!d.has(k) && item.ativo) saiu.push(item.titulo);
  const ca = contextoDoRepertorio(antes);
  const cd = contextoDoRepertorio(depois);
  if (ca.quem !== cd.quem) mudou.push(cd.quem.slice(0, 60));
  const regrasA = new Map(ca.regras.map((r) => [r.id, r.texto]));
  const regrasD = new Map(cd.regras.map((r) => [r.id, r.texto]));
  for (const [id, texto] of regrasD) {
    if (!regrasA.has(id)) entrou.push(texto.slice(0, 80));
    else if (regrasA.get(id) !== texto) mudou.push(texto.slice(0, 80));
  }
  for (const [id, texto] of regrasA) if (!regrasD.has(id)) saiu.push(texto.slice(0, 80));
  return { entrou, saiu, mudou };
}

export function semConteudo(listas: ListasResumo): boolean {
  return !listas.entrou.length && !listas.saiu.length && !listas.mudou.length;
}

export interface PedidoResumo {
  (listas: ListasResumo, sinal: AbortSignal): Promise<{ pt: ListasResumo; en: ListasResumo } | null>;
}

export function criarLivro(opcoes: {
  caminho: string | null;
  agora: () => number;
  pedirResumo: PedidoResumo;
  limiteResumosDia: number | null;
}) {
  let livro = lerLivro(opcoes.caminho);
  const pendentes = new Set<number>();

  function guardar() {
    return gravarLivro(opcoes.caminho, livro);
  }

  function garantirInicial(rep: Repertorio, autor: 'admin' | 'teste') {
    if (livro.versoes.length) return;
    const agora = new Date(opcoes.agora()).toISOString();
    livro.versoes.push({
      id: livro.proximoId++,
      nome: null,
      inicial: true,
      entrouEm: agora,
      saiuEm: null,
      autor,
      estado: structuredClone(rep.estado),
      resumo: { estado: 'sem_diferencas', simples: vazio() },
    });
    guardar();
  }

  function podeResumo(): boolean {
    if (opcoes.limiteResumosDia == null) return true;
    const dia = new Date(opcoes.agora()).toISOString().slice(0, 10);
    if (livro.resumosDia !== dia) {
      livro.resumosDia = dia;
      livro.resumosUsados = 0;
    }
    return livro.resumosUsados < opcoes.limiteResumosDia;
  }

  function agendar(versao: Versao, antes: Repertorio, depois: Repertorio) {
    const simples = diferencas(antes, depois);
    if (semConteudo(simples)) {
      versao.resumo = { estado: 'sem_diferencas', simples };
      guardar();
      return;
    }
    if (!podeResumo()) {
      versao.resumo = { estado: 'simples', simples, motivo: 'limite' };
      guardar();
      return;
    }
    versao.resumo = { estado: 'a_gerar', simples };
    guardar();
    if (pendentes.has(versao.id)) return;
    pendentes.add(versao.id);
    const ctrl = new AbortController();
    const tempo = setTimeout(() => ctrl.abort(), 30_000);
    void opcoes
      .pedirResumo(simples, ctrl.signal)
      .then((r) => {
        const atual = livro.versoes.find((v) => v.id === versao.id);
        if (!atual) return;
        if (!r) {
          atual.resumo = { estado: 'falhou', simples, motivo: 'indisponivel' };
        } else {
          if (opcoes.limiteResumosDia != null) livro.resumosUsados += 1;
          atual.resumo = { estado: 'pronto', pt: r.pt, en: r.en, simples };
        }
        guardar();
      })
      .catch(() => {
        const atual = livro.versoes.find((v) => v.id === versao.id);
        if (!atual) return;
        atual.resumo = { estado: 'falhou', simples, motivo: 'indisponivel' };
        guardar();
      })
      .finally(() => {
        clearTimeout(tempo);
        pendentes.delete(versao.id);
      });
  }

  return {
    livro: () => livro,
    garantirInicial,
    emVigor: () => emVigor(livro),
    listar(desde = 0, limite = 20) {
      const ordenadas = [...livro.versoes].sort((a, b) => b.id - a.id);
      return { versoes: ordenadas.slice(desde, desde + limite), total: ordenadas.length };
    },
    registar(repAntes: Repertorio, repDepois: Repertorio, autor: 'admin' | 'teste', nome: string | null) {
      const agora = new Date(opcoes.agora()).toISOString();
      const atual = emVigor(livro);
      if (atual) atual.saiuEm = agora;
      const versao: Versao = {
        id: livro.proximoId++,
        nome,
        inicial: false,
        entrouEm: agora,
        saiuEm: null,
        autor,
        estado: structuredClone(repDepois.estado),
        resumo: { estado: 'a_gerar', simples: vazio() },
      };
      livro.versoes.push(versao);
      guardar();
      agendar(versao, repAntes, repDepois);
      return versao;
    },
    /** Apaga de vez uma versão antiga. A versão em uso nunca se apaga. */
    apagar(id: number): { ok: true } | { ok: false; erro: string; codigo: 'versao' | 'em_uso' } {
      const v = livro.versoes.find((x) => x.id === id);
      if (!v) return { ok: false, erro: 'Versão desconhecida.', codigo: 'versao' };
      if (v.saiuEm === null) return { ok: false, erro: 'A versão em uso não pode ser apagada.', codigo: 'em_uso' };
      livro.versoes = livro.versoes.filter((x) => x.id !== id);
      guardar();
      return { ok: true };
    },
    nomear(id: number, nome: string | null): Versao | null {
      const v = livro.versoes.find((x) => x.id === id);
      if (!v) return null;
      v.nome = nome;
      guardar();
      return v;
    },
    desfazer(id: number, limiteMs: number): { ok: true; versao: Versao } | { ok: false; erro: string } {
      const atual = emVigor(livro);
      if (!atual || atual.id !== id || atual.inicial) return { ok: false, erro: 'Esta versão já não pode ser desfeita.' };
      if (opcoes.agora() - Date.parse(atual.entrouEm) > limiteMs) return { ok: false, erro: 'O prazo para desfazer terminou.' };
      const anterior = [...livro.versoes].filter((v) => v.id !== atual.id).sort((a, b) => b.id - a.id)[0];
      if (!anterior) return { ok: false, erro: 'Não há versão anterior.' };
      livro.versoes = livro.versoes.filter((v) => v.id !== atual.id);
      anterior.saiuEm = null;
      guardar();
      return { ok: true, versao: anterior };
    },
    restaurarDe(id: number, autor: 'admin' | 'teste', repAtual: Repertorio): { ok: true; estado: EstadoAdmin; versao: Versao } | { ok: false; erro: string } {
      const escolhida = livro.versoes.find((v) => v.id === id);
      if (!escolhida) return { ok: false, erro: 'Versão desconhecida.' };
      if (escolhida.saiuEm === null) return { ok: false, erro: 'Essa versão já está em vigor.' };
      const agora = new Date(opcoes.agora()).toISOString();
      const atual = emVigor(livro);
      if (atual) atual.saiuEm = agora;
      const versao: Versao = {
        id: livro.proximoId++,
        nome: null,
        inicial: false,
        entrouEm: agora,
        saiuEm: null,
        autor,
        origemId: escolhida.id,
        estado: structuredClone(escolhida.estado),
        resumo: { estado: 'a_gerar', simples: vazio() },
      };
      livro.versoes.push(versao);
      guardar();
      const antes = repAtual;
      const depois = { ...repAtual, estado: versao.estado };
      agendar(versao, antes, depois);
      return { ok: true, estado: versao.estado, versao };
    },
    tentarResumo(id: number, rep: Repertorio) {
      const v = livro.versoes.find((x) => x.id === id);
      if (!v) return null;
      v.resumo = { ...v.resumo, estado: 'a_tentar' };
      const anterior = [...livro.versoes].filter((x) => x.id < v.id).sort((a, b) => b.id - a.id)[0];
      const antes = anterior ? { ...rep, estado: anterior.estado } : { ...rep, estado: { ...rep.estado, contexto: contextoPadrao() as ContextoEditavel, copias: [], extras: [], desativados: { topicos: [], tonalidades: [] } } };
      agendar(v, antes, { ...rep, estado: v.estado });
      return v;
    },
    substituir(novo: LivroVersoes) {
      livro = novo;
      guardar();
    },
    foto(): LivroVersoes {
      return structuredClone(livro);
    },
  };
}

export type Livro = ReturnType<typeof criarLivro>;
