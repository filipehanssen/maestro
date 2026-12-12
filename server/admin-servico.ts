import { existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import path from 'node:path';
import {
  chaveCliente,
  cookieSessao,
  criarSessoes,
  criarTentativas,
  gravarSenhas,
  hashDe,
  lerCookie,
  lerSenhas,
  localPedido,
  origemObrigatoria,
  pedidoSeguro,
  perfilDaPalavra,
  responderJson,
  type Perfil,
} from './acesso.js';
import { contextoDoRepertorio, contextoPadrao, IDENTIDADE_PADRAO, validarContexto } from './contexto-editavel.js';
import { descricaoTocarPadrao, regrasTocarPadrao } from './prompt.js';
import { bytesParaTexto, eAudio, ligacaoParaTexto } from './extrair-material.js';
import { lerEpoch, zerarMemoria } from './memoria-conversa.js';
import { raizProjeto } from './env.js';
import {
  adicionarExtra,
  guardarComportamento,
  guardarEstudo,
  tituloRepetido as tituloJaExiste,
  LIMITES,
  aplicarEstado,
  aplicarRascunho,
  painelFabrica,
  textoComportamentoVisivel,
  editarExtra,
  carregarRepertorio,
  consultarRepertorio,
  definirAtivo,
  descricaoConsultarPadrao,
  enviarParaLixeira,
  estaNaLixeira,
  estimarTokens,
  gerarIdUnico,
  gravarCopia,
  guardarContexto,
  guardarTecnico,
  itensRepertorio,
  removerCopia,
  restaurarDaLixeira,
  tituloRepetido,
  type EstadoAdmin,
  type Repertorio,
  type TipoItem,
} from './repertorio.js';
import { criarLivro, type Livro, type LivroVersoes, type PedidoResumo, type Versao } from './versoes.js';

const JANELA_DESFAZER = 12_000;

export interface ServicoAdmin {
  real: Repertorio | null;
  agora: () => number;
  senhasCaminho: string;
  sessoes: ReturnType<typeof criarSessoes>;
  tentativas: ReturnType<typeof criarTentativas>;
  livro: (perfil: Perfil) => Livro;
  rep: (perfil: Perfil) => Repertorio | null;
  lerSenhas: () => ReturnType<typeof lerSenhas>;
  gravarSenhas: (d: ReturnType<typeof lerSenhas>) => void;
  reposicaoEm: () => string;
  reporTeste: () => { ok: true; hora: string } | { ok: false; erro: string };
  anularReposicao: () => { ok: true } | { ok: false; erro: string };
  sugerir: (pedido: string) => Promise<string | null>;
  estudar: (texto: string) => Promise<{ titulo: string; conteudo: string } | null>;
  transcrever: (nome: string, mime: string, bytes: Buffer) => Promise<string | null>;
  lerEpoch: () => number;
  zerarConversas: () => number;
}

export function pedirSugestaoXai(chave: string, modelo: string): (pedido: string) => Promise<string | null> {
  return async (pedido) => {
    if (!chave) return null;
    const res = await fetch('https://api.x.ai/v1/chat/completions', {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + chave, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: modelo,
        temperature: 0.4,
        messages: [
          {
            role: 'user',
            content:
              'És um assistente do professor da Hanssen Academia de Música. Propõe um texto curto, em português de Portugal, para o painel do Maestro. Diz sempre «teclado musical», nunca outro nome para o instrumento de teclas. Responde só com o texto proposto, sem aspas nem título. Pedido: ' +
              pedido,
          },
        ],
      }),
    });
    if (!res.ok) return null;
    const dados = (await res.json()) as { choices?: { message?: { content?: string } }[] };
    const texto = dados.choices?.[0]?.message?.content?.trim() ?? '';
    return texto ? texto.slice(0, 2000) : null;
  };
}

export function pedirResumoXai(chave: string, modelo: string): PedidoResumo {
  return async (listas, sinal) => {
    if (!chave) return null;
    const pedido = {
      model: modelo,
      temperature: 0,
      messages: [
        {
          role: 'user',
          content:
            'Resume diferenças de um professor de música, em JSON {"pt":{"entrou":[],"saiu":[],"mudou":[]},"en":{"entrou":[],"saiu":[],"mudou":[]}}. Frases curtas. Não inventes itens. Dados: ' +
            JSON.stringify(listas),
        },
      ],
    };
    const res = await fetch('https://api.x.ai/v1/chat/completions', {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + chave, 'Content-Type': 'application/json' },
      body: JSON.stringify(pedido),
      signal: sinal,
    });
    if (!res.ok) return null;
    const dados = (await res.json()) as { choices?: { message?: { content?: string } }[] };
    const texto = dados.choices?.[0]?.message?.content ?? '';
    const i = texto.indexOf('{');
    const f = texto.lastIndexOf('}');
    if (i < 0 || f < i) return null;
    const lido = JSON.parse(texto.slice(i, f + 1)) as { pt?: Listas; en?: Listas };
    const limpar = (v: Listas | undefined): Listas | null => {
      if (!v) return null;
      const arr = (x: unknown) => (Array.isArray(x) ? x.filter((n): n is string => typeof n === 'string').slice(0, 12) : []);
      return { entrou: arr(v.entrou), saiu: arr(v.saiu), mudou: arr(v.mudou) };
    };
    const pt = limpar(lido.pt);
    const en = limpar(lido.en);
    if (!pt || !en) return null;
    return { pt, en };
  };
}

interface Listas {
  entrou: string[];
  saiu: string[];
  mudou: string[];
}

export function criarServico(opcoes: {
  real: Repertorio | null;
  raiz?: string;
  pastaMd?: string;
  agora?: () => number;
  pedirResumo?: PedidoResumo;
  sugerir?: (pedido: string) => Promise<string | null>;
  estudar?: (texto: string) => Promise<{ titulo: string; conteudo: string } | null>;
  transcrever?: (nome: string, mime: string, bytes: Buffer) => Promise<string | null>;
}): ServicoAdmin {
  const raiz = opcoes.raiz ?? raizProjeto();
  const agora = opcoes.agora ?? (() => Date.now());
  const pedir = opcoes.pedirResumo ?? (async () => null);
  const senhasCaminho = path.join(raiz, 'admin-senhas.json');
  let senhas = lerSenhas(senhasCaminho);
  let teste: Repertorio | null = null;
  const caminhoReposicao = path.join(raiz, 'admin-reposicao.json');
  let reposicao = lerReposicao(caminhoReposicao);
  let snapshotReposicao: { ate: number; estado: EstadoAdmin; livro: LivroVersoes } | null = null;
  const sessoes = criarSessoes(agora);
  const tentativas = criarTentativas(agora);
  const livroReal = criarLivro({ caminho: path.join(raiz, 'admin-versoes.json'), agora, pedirResumo: pedir, limiteResumosDia: null });
  const livroTeste = criarLivro({ caminho: path.join(raiz, 'admin-versoes-teste.json'), agora, pedirResumo: pedir, limiteResumosDia: 20 });

  function carregarTeste(): Repertorio | null {
    if (!opcoes.real) return null;
    if (teste) return teste;
    const caminho = path.join(raiz, 'admin-teste.json');
    const novo = carregarRepertorio({ pasta: opcoes.pastaMd, caminhoEstado: caminho });
    if (!existsSync(caminho)) aplicarEstado(novo, structuredClone(opcoes.real.estado));
    teste = novo;
    livroTeste.garantirInicial(teste, 'teste');
    return teste;
  }

  return {
    real: opcoes.real,
    agora,
    senhasCaminho,
    sessoes,
    tentativas,
    livro: (perfil) => (perfil === 'admin' ? livroReal : livroTeste),
    rep: (perfil) => (perfil === 'admin' ? opcoes.real : carregarTeste()),
    lerSenhas: () => senhas,
    gravarSenhas: (d) => {
      senhas = d;
      gravarSenhas(senhasCaminho, d);
    },
    reposicaoEm: () => reposicao,
    reporTeste: () => {
      const real = opcoes.real;
      const espelho = carregarTeste();
      if (!real || !espelho) return { ok: false, erro: 'material' };
      snapshotReposicao = { ate: agora() + JANELA_DESFAZER, estado: structuredClone(espelho.estado), livro: livroTeste.foto() };
      const r = aplicarEstado(espelho, structuredClone(real.estado));
      if (!r.ok) { snapshotReposicao = null; return { ok: false, erro: 'gravar' }; }
      const hora = new Date(agora()).toISOString();
      reposicao = hora;
      gravarReposicao(caminhoReposicao, hora);
      livroTeste.substituir({
        versoes: [
          {
            id: 1,
            nome: null,
            inicial: true,
            entrouEm: hora,
            saiuEm: null,
            autor: 'teste',
            estado: structuredClone(real.estado),
            resumo: { estado: 'sem_diferencas', simples: { entrou: [], saiu: [], mudou: [] } },
          },
        ],
        proximoId: 2,
        resumosDia: '',
        resumosUsados: 0,
      });
      return { ok: true, hora };
    },
    sugerir: opcoes.sugerir ?? (async () => null),
    estudar: opcoes.estudar ?? (async () => null),
    transcrever: opcoes.transcrever ?? (async () => null),
    lerEpoch: () => lerEpoch(raiz),
    zerarConversas: () => zerarMemoria(raiz),
    anularReposicao: () => {
      const snap = snapshotReposicao;
      const espelho = carregarTeste();
      if (!snap || !espelho || agora() > snap.ate) return { ok: false, erro: 'O prazo para desfazer terminou.' };
      const aplicado = aplicarEstado(espelho, structuredClone(snap.estado));
      if (!aplicado.ok) return aplicado;
      livroTeste.substituir(snap.livro);
      snapshotReposicao = null;
      return { ok: true };
    },
  };
}

function lerReposicao(caminho: string): string {
  try {
    const o = JSON.parse(readFileSync(caminho, 'utf8')) as { em?: unknown };
    return typeof o.em === 'string' ? o.em : '';
  } catch {
    return '';
  }
}

function gravarReposicao(caminho: string, em: string): void {
  try {
    const tmp = caminho + '.tmp';
    writeFileSync(tmp, JSON.stringify({ em }) + '\n', { mode: 0o600 });
    renameSync(tmp, caminho);
  } catch {
    /* a hora fica na memória desta execução */
  }
}

function vista(v: Versao) {
  return {
    id: v.id,
    nome: v.nome,
    inicial: v.inicial,
    entrouEm: v.entrouEm,
    saiuEm: v.saiuEm,
    autor: v.autor,
    resumo: { estado: v.resumo.estado, pt: v.resumo.pt, en: v.resumo.en, simples: v.resumo.simples, motivo: v.resumo.motivo },
    origemId: v.origemId ?? null,
  };
}

function antesDe(rep: Repertorio): Repertorio {
  return { ...rep, estado: structuredClone(rep.estado) };
}

function nomeVersao(v: unknown): string | null {
  if (typeof v !== 'string') return null;
  const t = v.trim();
  if (!t) return null;
  return t.slice(0, 60);
}

function guardar(
  servico: ServicoAdmin,
  perfil: Perfil,
  versaoBase: unknown,
  forcar: boolean,
  nome: string | null,
  mutar: (rep: Repertorio) => { ok: true } | { ok: false; erro: string },
) {
  const rep = servico.rep(perfil);
  if (!rep) return { estado: 503, corpo: { ok: false, codigo: 'material' } };
  const livro = servico.livro(perfil);
  livro.garantirInicial(rep, perfil);
  const atual = livro.emVigor();
  const base = typeof versaoBase === 'number' ? versaoBase : Number(versaoBase);
  if (!forcar && atual && base !== atual.id) {
    return { estado: 409, corpo: { ok: false, codigo: 'conflito', hora: atual.entrouEm, versao: atual.id } };
  }
  const antes = antesDe(rep);
  const r = mutar(rep);
  if (!r.ok) return { estado: 400, corpo: { ok: false, codigo: 'validacao', erro: r.erro } };
  const versao = livro.registar(antes, rep, perfil, nome);
  return { estado: 200, corpo: { ok: true, versaoId: versao.id, versaoBase: versao.id, hora: versao.entrouEm } };
}

export async function tratarPedido(
  servico: ServicoAdmin,
  dadosContexto: (rep: Repertorio, pedido: { idioma?: unknown; instrumento?: unknown; topico?: unknown; tonalidade?: unknown }) => unknown,
  req: IncomingMessage,
  res: ServerResponse,
  url: URL,
  lerCorpo: (req: IncomingMessage, limite: number) => Promise<string>,
): Promise<boolean> {
  const caminho = url.pathname;
  const pagina = caminho === '/admin' || caminho === '/admin/';
  if (!pagina && !caminho.startsWith('/api/admin')) return false;
  const senhas = servico.lerSenhas();
  if (!localPedido(req) && !senhas.remoto) {
    res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store' }).end('O admin só abre neste computador.');
    return true;
  }
  const metodo = req.method || 'GET';
  const seguro = pedidoSeguro(req);
  if (metodo !== 'GET' && metodo !== 'HEAD' && !origemObrigatoria(req)) {
    responderJson(res, 403, { ok: false, codigo: 'origem' });
    return true;
  }

  if (metodo === 'POST' && caminho === '/api/admin/entrar') {
    const corpo = await jsonCorpo(req, res, lerCorpo);
    if (!corpo) return true;
    const cliente = chaveCliente(req);
    const bloqueio = servico.tentativas.ver(cliente);
    if (bloqueio.bloqueado) {
      responderJson(res, 429, { ok: false, codigo: 'bloqueio', segundos: bloqueio.segundos });
      return true;
    }
    const palavra = typeof corpo.palavraPasse === 'string' ? corpo.palavraPasse : '';
    const perfil = perfilDaPalavra(servico.lerSenhas(), palavra);
    if (!perfil) {
      const segundos = servico.tentativas.falhar(cliente);
      if (segundos) responderJson(res, 429, { ok: false, codigo: 'bloqueio', segundos });
      else responderJson(res, 401, { ok: false, codigo: 'palavra' });
      return true;
    }
    servico.tentativas.zerar(cliente);
    const sessao = servico.sessoes.abrir(perfil, perfil === 'teste' ? servico.reposicaoEm() : '');
    responderJson(res, 200, { ok: true, perfil }, { 'Set-Cookie': cookieSessao(sessao.token, seguro, 8 * 60 * 60) });
    return true;
  }

  const token = lerCookie(req, 'maestro_admin');
  const sessao = servico.sessoes.ler(token);
  if (pagina && (metodo === 'GET' || metodo === 'HEAD')) {
    const ficheiro = path.join(raizProjeto(), 'server', 'admin-pagina.html');
    if (!existsSync(ficheiro)) {
      res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' }).end('Falta server/admin-pagina.html.');
      return true;
    }
    res.writeHead(sessao ? 200 : 401, {
      'Content-Type': 'text/html; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'no-referrer',
      'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; img-src 'self'; connect-src 'self'; frame-ancestors 'none'",
    });
    res.end(metodo === 'HEAD' ? undefined : readFileSync(ficheiro));
    return true;
  }
  if (!sessao) {
    responderJson(res, 401, { ok: false, codigo: 'sem_sessao' });
    return true;
  }
  if (metodo === 'POST' && caminho === '/api/admin/sair') {
    servico.sessoes.fechar(token);
    responderJson(res, 200, { ok: true }, { 'Set-Cookie': cookieSessao('', seguro, 0) });
    return true;
  }

  const perfil = sessao.perfil;
  const rep = servico.rep(perfil);
  const aviso = perfil === 'teste' && servico.reposicaoEm() && sessao.reposicaoVista !== servico.reposicaoEm() ? servico.reposicaoEm() : '';
  if (aviso) sessao.reposicaoVista = servico.reposicaoEm();

  if (metodo === 'GET' && caminho === '/api/admin/eu') {
    responderJson(res, 200, { ok: true, perfil, material: !!rep, avisoReposicao: aviso || null, remoto: servico.lerSenhas().remoto, reposicaoEm: perfil === 'admin' ? servico.reposicaoEm() || null : null });
    return true;
  }

  if (metodo === 'GET' && caminho === '/api/admin/contexto' && rep) {
    const q = url.searchParams;
    const livro = servico.livro(perfil);
    livro.garantirInicial(rep, perfil);
    responderJson(res, 200, {
      ok: true,
      perfil,
      versaoBase: livro.emVigor()?.id ?? 0,
      contexto: contextoDoRepertorio(rep),
      lixeira: rep.estado.lixeira,
      painel: rep.estado.painel ?? null,
      fabrica: painelFabrica(),
      instrucoes: rep.estado.tecnico?.regrasTocar || regrasTocarPadrao(),
      instrucoesPadrao: regrasTocarPadrao(),
      itens: listaItens(rep),
      padrao: contextoPadrao(),
      comportamentoTexto: textoComportamentoVisivel(rep),
      comportamentoPadrao: IDENTIDADE_PADRAO,
      estudo: rep.estado.estudo ?? null,
      avisoReposicao: aviso || null,
      ...((dadosContexto(rep, { idioma: q.get('idioma'), instrumento: q.get('instrumento'), topico: q.get('topico'), tonalidade: q.get('tonalidade') }) as object)),
    });
    return true;
  }
  if (metodo === 'GET' && caminho === '/api/admin/contexto' && !rep) {
    responderJson(res, 200, { ok: true, perfil, material: false, contexto: contextoPadrao(), padrao: contextoPadrao(), versaoBase: 0 });
    return true;
  }

  if (metodo === 'POST' && caminho === '/api/admin/memoria/zerar') {
    responderJson(res, 200, { ok: true, epoch: servico.zerarConversas() });
    return true;
  }

  if (metodo === 'POST' && caminho === '/api/admin/estudar') {
    const corpo = await jsonCorpo(req, res, lerCorpo, 12_000_000);
    if (!corpo) return true;
    const nome = typeof corpo.nome === 'string' ? corpo.nome : '';
    const mime = typeof corpo.mime === 'string' ? corpo.mime : '';
    const url = typeof corpo.url === 'string' ? corpo.url.trim() : '';
    let texto = '';
    if (typeof corpo.base64 === 'string' && corpo.base64) {
      const bytes = Buffer.from(corpo.base64, 'base64');
      if (bytes.length > 8_000_000) {
        responderJson(res, 413, { ok: false, codigo: 'grande', erro: 'O ficheiro é demasiado grande.' });
        return true;
      }
      texto = eAudio(nome, mime)
        ? (await servico.transcrever(nome || 'audio', mime || 'application/octet-stream', bytes)) || ''
        : bytesParaTexto(nome, mime, bytes);
    }
    if (!texto && url) texto = await ligacaoParaTexto(url);
    if (!texto.trim()) {
      responderJson(res, 400, { ok: false, codigo: 'vazio', erro: 'Não consegui ler o material.' });
      return true;
    }
    const assunto = await servico.estudar(texto);
    if (!assunto) {
      responderJson(res, 502, { ok: false, codigo: 'estudo', erro: 'Não consegui destilar o material.' });
      return true;
    }
    responderJson(res, 200, { ok: true, titulo: assunto.titulo, conteudo: assunto.conteudo });
    return true;
  }

  if (metodo === 'POST' && caminho === '/api/admin/contexto') {
    const corpo = await jsonCorpo(req, res, lerCorpo);
    if (!corpo) return true;
    const ctx = validarContexto(corpo.contexto ?? corpo);
    if (!ctx.ok) {
      responderJson(res, 400, { ok: false, codigo: 'validacao', erro: ctx.erro, validacao: ctx.codigo, indice: ctx.indice ?? null, campo: ctx.campo ?? null });
      return true;
    }
    const r = guardar(servico, perfil, corpo.versaoBase, corpo.forcar === true, nomeVersao(corpo.nome), (alvo) => guardarContexto(alvo, ctx.contexto, corpo.lixeiraRegras));
    responderJson(res, r.estado, r.corpo);
    return true;
  }

  if (metodo === 'POST' && caminho === '/api/admin/aplicar') {
    const corpo = await jsonCorpo(req, res, lerCorpo);
    if (!corpo) return true;
    const texto = typeof corpo.instrucoes === 'string' ? corpo.instrucoes.replace(/\r\n/g, '\n').trim() : '';
    if (texto.length > 8000) {
      responderJson(res, 400, { ok: false, codigo: 'validacao', erro: 'As instruções técnicas são demasiado longas.' });
      return true;
    }
    const instrucoes = texto && texto !== regrasTocarPadrao().trim() ? texto : null;
    const r = guardar(servico, perfil, corpo.versaoBase, corpo.forcar === true, nomeVersao(corpo.nome), (alvo) => aplicarRascunho(alvo, corpo, instrucoes));
    responderJson(res, r.estado, { ...r.corpo, itens: r.estado === 200 && servico.rep(perfil) ? listaItens(servico.rep(perfil)!) : undefined });
    return true;
  }

  if (metodo === 'POST' && caminho === '/api/admin/sugerir') {
    const corpo = await jsonCorpo(req, res, lerCorpo);
    if (!corpo) return true;
    const pedido = typeof corpo.pedido === 'string' ? corpo.pedido.trim().slice(0, 2000) : '';
    if (!pedido) {
      responderJson(res, 400, { ok: false, codigo: 'validacao', erro: 'Falta o pedido da sugestão.' });
      return true;
    }
    try {
      const proposta = await servico.sugerir(pedido);
      if (!proposta) responderJson(res, 503, { ok: false, codigo: 'sugestao', erro: 'A sugestão não está disponível neste momento.' });
      else responderJson(res, 200, { ok: true, proposta });
    } catch {
      responderJson(res, 502, { ok: false, codigo: 'sugestao', erro: 'A sugestão falhou. Nada foi alterado.' });
    }
    return true;
  }

  if (metodo === 'POST' && caminho === '/api/admin/analisar') {
    const corpo = await jsonCorpo(req, res, lerCorpo);
    if (!corpo) return true;
    if (!rep) {
      responderJson(res, 503, { ok: false, codigo: 'material' });
      return true;
    }
    const { analisarContexto } = await import('./analisador.js');
    const idioma = corpo.idioma === 'en' ? 'en' : 'pt-PT';
    const instrumento = corpo.instrumento === 'guitarra' ? 'guitarra' : 'teclado';
    const rascunho = corpo.rascunho && typeof corpo.rascunho === 'object' ? (corpo.rascunho as never) : undefined;
    responderJson(res, 200, { ok: true, analise: analisarContexto(rep, idioma, instrumento, rascunho) });
    return true;
  }

  /** Só leitura: monta o prompt de um rascunho numa cópia em memória. Nada é gravado. */
  if (metodo === 'POST' && caminho === '/api/admin/inspecionar') {
    const corpo = await jsonCorpo(req, res, lerCorpo);
    if (!corpo) return true;
    if (!rep) {
      responderJson(res, 503, { ok: false, codigo: 'material' });
      return true;
    }
    const pedidoCtx = { idioma: corpo.idioma, instrumento: corpo.instrumento, topico: corpo.topico, tonalidade: corpo.tonalidade };
    if (corpo.rascunho == null) {
      responderJson(res, 200, { ok: true, rascunho: false, ...(dadosContexto(rep, pedidoCtx) as object) });
      return true;
    }
    const bruto = corpo.rascunho && typeof corpo.rascunho === 'object' ? (corpo.rascunho as Record<string, unknown>) : {};
    const texto = typeof bruto.instrucoes === 'string' ? bruto.instrucoes.replace(/\r\n/g, '\n').trim() : '';
    const instrucoes = texto && texto !== regrasTocarPadrao().trim() ? texto.slice(0, 8000) : null;
    const copia: Repertorio = { ...rep, estado: structuredClone(rep.estado), caminhoEstado: null };
    const r = aplicarRascunho(copia, bruto, instrucoes);
    if (!r.ok) {
      responderJson(res, 400, { ok: false, codigo: 'validacao', erro: r.erro });
      return true;
    }
    responderJson(res, 200, { ok: true, rascunho: true, ...(dadosContexto(copia, pedidoCtx) as object) });
    return true;
  }

  if (!rep) {
    if (metodo === 'GET' && caminho === '/api/admin/versoes') {
      responderJson(res, 200, { ok: true, total: 0, versoes: [], material: false });
      return true;
    }
    if (caminho.startsWith('/api/admin/repertorio') || caminho === '/api/admin/desfazer' || caminho === '/api/admin/consulta' || caminho.startsWith('/api/admin/versoes')) {
      responderJson(res, 503, { ok: false, codigo: 'material' });
      return true;
    }
  }

  if (!rep) {
    if (metodo === 'POST' && (caminho === '/api/admin/senhas' || caminho === '/api/admin/acesso' || caminho === '/api/admin/teste/repor')) {
      return rotasConta(servico, perfil, caminho, req, res, lerCorpo);
    }
    responderJson(res, 404, { ok: false, codigo: 'rota' });
    return true;
  }

  const livro = servico.livro(perfil);
  livro.garantirInicial(rep, perfil);

  /** Ecrã simples: grava o texto único de comportamento numa nova versão. */
  if (metodo === 'POST' && caminho === '/api/admin/comportamento') {
    const corpo = await jsonCorpo(req, res, lerCorpo);
    if (!corpo) return true;
    const estudo = corpo.usarEstudo === true ? rep.estado.estudo : null;
    const texto = estudo ? estudo.texto : typeof corpo.texto === 'string' ? corpo.texto.replace(/\r\n/g, '\n').trim() : '';
    if (!texto || texto.length > 8000) {
      responderJson(res, 400, { ok: false, codigo: 'validacao', erro: 'O comportamento precisa de texto (até 8000 caracteres).' });
      return true;
    }
    const agoraIso = new Date(servico.agora()).toISOString();
    const r = guardar(servico, perfil, corpo.versaoBase, corpo.forcar === true, nomeVersao(corpo.nome), (alvo) => guardarComportamento(alvo, texto, estudo ? agoraIso : undefined));
    responderJson(res, r.estado, r.estado === 200 ? { ...r.corpo, texto, deEstudo: !!estudo } : r.corpo);
    return true;
  }

  /** Ecrã simples: acrescenta um ficheiro ou um link ao repertório, com o texto que for possível ler. */
  if (metodo === 'POST' && caminho === '/api/admin/repertorio/material') {
    const corpo = await jsonCorpo(req, res, lerCorpo, 12_000_000);
    if (!corpo) return true;
    const m = await lerMaterial(servico, corpo);
    if (!m.ok) {
      responderJson(res, m.estado, { ok: false, codigo: m.codigo, erro: m.erro });
      return true;
    }
    let novo: { id: string; titulo: string } | null = null;
    const r = guardar(servico, perfil, corpo.versaoBase, corpo.forcar === true, nomeVersao(corpo.nome), (alvo) => {
      let titulo = m.titulo;
      for (let n = 2; tituloJaExiste(alvo, 'topico', titulo) && n < 100; n++) titulo = (m.titulo.slice(0, LIMITES.titulo - 6) + ' (' + n + ')').trim();
      const id = gerarIdUnico(alvo, 'topico', titulo);
      novo = { id, titulo };
      return adicionarExtra(alvo, { tipo: 'topico', id, titulo, conteudo: m.conteudo });
    });
    responderJson(res, r.estado, r.estado === 200 ? { ...r.corpo, item: { ...(novo as unknown as object), fonte: m.fonte, lido: m.lido } } : r.corpo);
    return true;
  }

  /** Ecrã simples: o que o Maestro entendeu do comportamento e do repertório. Fica gravado no estado, sem criar versão. */
  if (metodo === 'POST' && caminho === '/api/admin/entender') {
    const corpo = await jsonCorpo(req, res, lerCorpo);
    if (!corpo) return true;
    const texto = typeof corpo.comportamento === 'string' && corpo.comportamento.trim() ? corpo.comportamento.replace(/\r\n/g, '\n').trim().slice(0, 8000) : textoComportamentoVisivel(rep);
    const ativos = itensRepertorio(rep).filter((i) => i.ativo && !estaNaLixeira(rep, i.tipo, i.id));
    const assuntos = ativos.filter((i) => i.tipo === 'topico');
    const tonalidades = ativos.filter((i) => i.tipo === 'tonalidade');
    const material =
      'Diz, em tópicos curtos e claros, o que entendeste sobre como te deves comportar e sobre o que sabes ensinar com este repertório.\n\nComportamento definido pelo professor:\n' +
      texto +
      '\n\nRepertório ativo (' + assuntos.length + ' assuntos, ' + tonalidades.length + ' tonalidades):\n' +
      assuntos.map((i) => '- ' + i.titulo + ': ' + i.conteudo.replace(/\s+/g, ' ').slice(0, 300)).join('\n');
    let estudo: { titulo: string; conteudo: string } | null = null;
    try {
      estudo = await servico.estudar(material);
    } catch {
      estudo = null;
    }
    const resultado = {
      texto: estudo ? estudo.conteudo : resumoLocal(texto, assuntos.map((i) => i.titulo), tonalidades.length),
      modo: (estudo ? 'estudo' : 'resumo') as 'estudo' | 'resumo',
      em: new Date(servico.agora()).toISOString(),
      assuntos: assuntos.length,
      tonalidades: tonalidades.length,
      consolidadoEm: null,
    };
    const gravado = guardarEstudo(rep, resultado);
    responderJson(res, 200, {
      ok: true,
      ...resultado,
      titulo: estudo ? estudo.titulo : null,
      gravado: gravado.ok,
      estudo: rep.estado.estudo ?? null,
    });
    return true;
  }

  if (metodo === 'GET' && caminho === '/api/admin/repertorio') {
    responderJson(res, 200, { ok: true, versaoBase: livro.emVigor()?.id ?? 0, itens: listaItens(rep), lixeira: rep.estado.lixeira, avisoReposicao: aviso || null });
    return true;
  }

  if (metodo === 'POST' && caminho === '/api/admin/repertorio/toggle') {
    const corpo = await jsonCorpo(req, res, lerCorpo);
    if (!corpo) return true;
    const r = guardar(servico, perfil, corpo.versaoBase, corpo.forcar === true, nomeVersao(corpo.nome), (alvo) => definirAtivo(alvo, corpo.tipo, corpo.id, corpo.ativo));
    responderJson(res, r.estado, r.corpo);
    return true;
  }

  if (metodo === 'POST' && caminho === '/api/admin/repertorio/copia') {
    const corpo = await jsonCorpo(req, res, lerCorpo);
    if (!corpo) return true;
    const r = guardar(servico, perfil, corpo.versaoBase, corpo.forcar === true, nomeVersao(corpo.nome), (alvo) => gravarCopia(alvo, corpo.tipo, corpo.id, corpo.titulo, corpo.conteudo));
    responderJson(res, r.estado, r.corpo);
    return true;
  }

  if (metodo === 'POST' && caminho === '/api/admin/repertorio/original') {
    const corpo = await jsonCorpo(req, res, lerCorpo);
    if (!corpo) return true;
    const r = guardar(servico, perfil, corpo.versaoBase, corpo.forcar === true, nomeVersao(corpo.nome), (alvo) => removerCopia(alvo, corpo.tipo, corpo.id));
    responderJson(res, r.estado, r.corpo);
    return true;
  }

  if (metodo === 'POST' && caminho === '/api/admin/repertorio/adicionar') {
    const corpo = await jsonCorpo(req, res, lerCorpo);
    if (!corpo) return true;
    const r = guardar(servico, perfil, corpo.versaoBase, corpo.forcar === true, nomeVersao(corpo.nome), (alvo) => {
      if (corpo.tipo !== 'topico' && corpo.tipo !== 'tonalidade') return { ok: false, erro: 'Tipo inválido.' };
      const titulo = typeof corpo.titulo === 'string' ? corpo.titulo.trim() : '';
      if (tituloRepetido(alvo, corpo.tipo, titulo)) return { ok: false, erro: 'Já existe um item com este título neste tipo.' };
      const id = typeof corpo.id === 'string' && corpo.id.trim() ? corpo.id : gerarIdUnico(alvo, corpo.tipo, titulo);
      return adicionarExtra(alvo, { tipo: corpo.tipo, id, titulo: corpo.titulo, conteudo: corpo.conteudo });
    });
    responderJson(res, r.estado, r.corpo);
    return true;
  }

  if (metodo === 'POST' && caminho === '/api/admin/repertorio/editar') {
    const corpo = await jsonCorpo(req, res, lerCorpo);
    if (!corpo) return true;
    const r = guardar(servico, perfil, corpo.versaoBase, corpo.forcar === true, nomeVersao(corpo.nome), (alvo) => editarExtra(alvo, corpo.tipo, corpo.id, corpo.titulo, corpo.conteudo));
    responderJson(res, r.estado, r.corpo);
    return true;
  }

  if (metodo === 'POST' && caminho === '/api/admin/repertorio/apagar') {
    const corpo = await jsonCorpo(req, res, lerCorpo);
    if (!corpo) return true;
    const r = guardar(servico, perfil, corpo.versaoBase, corpo.forcar === true, nomeVersao(corpo.nome), (alvo) => enviarParaLixeira(alvo, corpo.tipo, corpo.id));
    responderJson(res, r.estado, r.corpo);
    return true;
  }

  if (metodo === 'POST' && caminho === '/api/admin/lixeira/restaurar') {
    const corpo = await jsonCorpo(req, res, lerCorpo);
    if (!corpo) return true;
    const r = guardar(servico, perfil, corpo.versaoBase, corpo.forcar === true, nomeVersao(corpo.nome), (alvo) => restaurarDaLixeira(alvo, corpo.tipo, corpo.id));
    responderJson(res, r.estado, r.corpo);
    return true;
  }

  if (metodo === 'POST' && caminho === '/api/admin/tecnico') {
    const corpo = await jsonCorpo(req, res, lerCorpo);
    if (!corpo) return true;
    const ler = (valor: unknown, padrao: string) => {
      if (valor === null || valor === undefined || valor === '') return null;
      if (typeof valor !== 'string') return { erro: 'Texto inválido.' };
      const t = valor.replace(/\r\n/g, '\n').trim();
      if (!t || t === padrao.trim()) return null;
      if (t.length > 8000) return { erro: 'O texto é demasiado longo.' };
      return t;
    };
    const regrasTocar = ler(corpo.regrasTocar, regrasTocarPadrao());
    const descricaoTocar = ler(corpo.descricaoTocar, descricaoTocarPadrao());
    const descricaoConsultar = ler(corpo.descricaoConsultar, descricaoConsultarPadrao());
    const falha = [regrasTocar, descricaoTocar, descricaoConsultar].find((v) => v && typeof v === 'object' && 'erro' in v) as { erro: string } | undefined;
    if (falha) {
      responderJson(res, 400, { ok: false, codigo: 'validacao', erro: falha.erro });
      return true;
    }
    const r = guardar(servico, perfil, corpo.versaoBase, corpo.forcar === true, nomeVersao(corpo.nome), (alvo) =>
      guardarTecnico(alvo, {
        regrasTocar: regrasTocar as string | null,
        descricaoTocar: descricaoTocar as string | null,
        descricaoConsultar: descricaoConsultar as string | null,
      }),
    );
    responderJson(res, r.estado, r.corpo);
    return true;
  }

  if (metodo === 'POST' && caminho === '/api/admin/desfazer') {
    const corpo = await jsonCorpo(req, res, lerCorpo);
    if (!corpo) return true;
    if (corpo.reposicao === true) {
      if (perfil !== 'admin') {
        responderJson(res, 403, { ok: false, codigo: 'so_admin' });
        return true;
      }
      const anulado = servico.anularReposicao();
      responderJson(res, anulado.ok ? 200 : 400, anulado.ok ? { ok: true } : { ok: false, erro: anulado.erro });
      return true;
    }
    const id = Number(corpo.versaoId);
    const feito = livro.desfazer(id, JANELA_DESFAZER);
    if (!feito.ok) {
      responderJson(res, 400, feito);
      return true;
    }
    const aplicado = aplicarEstado(rep, structuredClone(feito.versao.estado));
    if (!aplicado.ok) {
      responderJson(res, 400, aplicado);
      return true;
    }
    responderJson(res, 200, { ok: true, versaoBase: feito.versao.id, contexto: contextoDoRepertorio(rep) });
    return true;
  }

  if (metodo === 'GET' && caminho === '/api/admin/versoes') {
    const desde = Number(url.searchParams.get('desde') || 0);
    const paginaLista = livro.listar(Number.isFinite(desde) ? desde : 0, 20);
    responderJson(res, 200, { ok: true, total: paginaLista.total, versoes: paginaLista.versoes.map(vista) });
    return true;
  }

  if (metodo === 'POST' && caminho === '/api/admin/versoes/apagar') {
    const corpo = await jsonCorpo(req, res, lerCorpo);
    if (!corpo) return true;
    const feito = livro.apagar(Number(corpo.versaoId));
    if (!feito.ok) responderJson(res, feito.codigo === 'versao' ? 404 : 400, { ok: false, codigo: feito.codigo, erro: feito.erro });
    else responderJson(res, 200, { ok: true });
    return true;
  }

  const ver = caminho.match(/^\/api\/admin\/versoes\/(\d+)(\/nome|\/restaurar|\/resumo)?$/);
  if (ver) {
    const id = Number(ver[1]);
    const acao = ver[2] || '';
    if (metodo === 'GET' && !acao) {
      const v = livro.livro().versoes.find((x) => x.id === id);
      if (!v) {
        responderJson(res, 404, { ok: false, codigo: 'versao' });
        return true;
      }
      const foto = { ...rep, estado: v.estado };
      responderJson(res, 200, {
        ok: true,
        versao: vista(v),
        contexto: contextoDoRepertorio(foto),
        itens: listaItens(foto),
        painel: v.estado.painel ?? null,
        lixeira: v.estado.lixeira ?? { regras: [], itens: [] },
        instrucoes: v.estado.tecnico?.regrasTocar || regrasTocarPadrao(),
      });
      return true;
    }
    if (metodo === 'POST' && acao === '/nome') {
      const corpo = await jsonCorpo(req, res, lerCorpo);
      if (!corpo) return true;
      const v = livro.nomear(id, nomeVersao(corpo.nome));
      if (!v) responderJson(res, 404, { ok: false, codigo: 'versao' });
      else responderJson(res, 200, { ok: true, versao: vista(v) });
      return true;
    }
    if (metodo === 'POST' && acao === '/restaurar') {
      const corpo = await jsonCorpo(req, res, lerCorpo);
      if (!corpo) return true;
      const atual = livro.emVigor();
      const base = Number(corpo.versaoBase);
      if (corpo.forcar !== true && atual && base !== atual.id) {
        responderJson(res, 409, { ok: false, codigo: 'conflito', hora: atual.entrouEm, versao: atual.id });
        return true;
      }
      const feito = livro.restaurarDe(id, perfil, rep);
      if (!feito.ok) {
        responderJson(res, 400, feito);
        return true;
      }
      const aplicado = aplicarEstado(rep, structuredClone(feito.estado));
      if (!aplicado.ok) {
        responderJson(res, 400, aplicado);
        return true;
      }
      responderJson(res, 200, { ok: true, versaoId: feito.versao.id, versaoBase: feito.versao.id, hora: feito.versao.entrouEm });
      return true;
    }
    if (metodo === 'POST' && acao === '/resumo') {
      const v = livro.tentarResumo(id, rep);
      if (!v) responderJson(res, 404, { ok: false, codigo: 'versao' });
      else responderJson(res, 200, { ok: true, versao: vista(v) });
      return true;
    }
  }

  if (metodo === 'POST' && (caminho === '/api/admin/teste/repor' || caminho === '/api/admin/senhas' || caminho === '/api/admin/acesso')) {
    return rotasConta(servico, perfil, caminho, req, res, lerCorpo);
  }

  if (metodo === 'GET' && caminho === '/api/admin/consulta') {
    const q = url.searchParams;
    const consulta = consultarRepertorio(rep, { topico: q.get('topico') || '', tonalidade: q.get('tonalidade') || '' });
    responderJson(res, 200, { ok: true, consulta, caracteres: consulta.caracteres, tokensEstimados: estimarTokens(consulta.caracteres) });
    return true;
  }

  responderJson(res, 404, { ok: false, codigo: 'rota' });
  return true;
}

async function rotasConta(
  servico: ServicoAdmin,
  perfil: Perfil,
  caminho: string,
  req: IncomingMessage,
  res: ServerResponse,
  lerCorpo: (req: IncomingMessage, limite: number) => Promise<string>,
): Promise<boolean> {
  if (perfil !== 'admin') {
    responderJson(res, 403, { ok: false, codigo: 'so_admin' });
    return true;
  }
  if (caminho === '/api/admin/teste/repor') {
    const r = servico.reporTeste();
    responderJson(res, r.ok ? 200 : 503, r.ok ? { ok: true, hora: r.hora } : { ok: false, codigo: 'material' });
    return true;
  }
  const corpo = await jsonCorpo(req, res, lerCorpo);
  if (!corpo) return true;
  if (caminho === '/api/admin/acesso') {
    const dados = { ...servico.lerSenhas(), remoto: corpo.remoto === true };
    servico.gravarSenhas(dados);
    responderJson(res, 200, { ok: true, remoto: dados.remoto });
    return true;
  }
  const atual = typeof corpo.atual === 'string' ? corpo.atual : '';
  const nova = typeof corpo.nova === 'string' ? corpo.nova : '';
  const alvo = corpo.alvo === 'teste' ? 'teste' : 'admin';
  if (perfilDaPalavra(servico.lerSenhas(), atual) !== 'admin') {
    responderJson(res, 401, { ok: false, codigo: 'palavra' });
    return true;
  }
  if (nova.length < 8 || nova.length > 200) {
    responderJson(res, 400, { ok: false, codigo: 'validacao', erro: 'A palavra-passe nova precisa de 8 a 200 caracteres.' });
    return true;
  }
  const dados = servico.lerSenhas();
  const seguinte = { admin: dados.admin, teste: dados.teste, remoto: dados.remoto };
  seguinte[alvo] = hashDe(nova);
  servico.gravarSenhas(seguinte);
  if (alvo === 'admin') {
    servico.sessoes.fecharPerfil('admin');
    responderJson(res, 200, { ok: true, sair: true }, { 'Set-Cookie': cookieSessao('', pedidoSeguro(req), 0) });
    return true;
  }
  responderJson(res, 200, { ok: true, sair: false });
  return true;
}


type Fonte = 'Markdown' | 'PDF' | 'Áudio' | 'Vídeo' | 'Documento' | 'Texto' | 'Ligação';

function tipoFicheiro(nome: string, mime: string): Fonte {
  const ext = path.extname(nome).toLowerCase();
  const m = mime.toLowerCase();
  if (ext === '.md' || ext === '.markdown' || m === 'text/markdown') return 'Markdown';
  if (ext === '.pdf' || m === 'application/pdf') return 'PDF';
  if (eAudio(nome, mime)) return 'Áudio';
  if (m.startsWith('video/') || ['.mp4', '.mov', '.m4v', '.avi', '.mkv'].includes(ext)) return 'Vídeo';
  if (ext === '.doc' || ext === '.docx' || m.includes('msword') || m.includes('wordprocessingml')) return 'Documento';
  return 'Texto';
}

function tamanhoLegivel(n: number): string {
  if (n < 1024) return n + ' B';
  if (n < 1024 * 1024) return Math.round(n / 1024) + ' KB';
  return (n / (1024 * 1024)).toFixed(1).replace('.', ',') + ' MB';
}

function linhaUnica(v: unknown, max: number): string {
  return typeof v === 'string' ? v.replace(/[\r\n]+/g, ' ').trim().slice(0, max) : '';
}

function montarConteudo(cabecalho: string, texto: string, aviso: string): string {
  const corpo = texto.trim() ? texto.trim() : aviso;
  return (cabecalho + '\n\n' + corpo).slice(0, LIMITES.conteudo);
}

async function lerMaterial(
  servico: ServicoAdmin,
  corpo: Record<string, unknown>,
): Promise<{ ok: true; titulo: string; conteudo: string; fonte: Fonte; lido: boolean } | { ok: false; estado: number; codigo: string; erro: string }> {
  const url = typeof corpo.url === 'string' ? corpo.url.trim() : '';
  if (url) {
    let destino: URL;
    try {
      destino = new URL(url);
    } catch {
      return { ok: false, estado: 400, codigo: 'link', erro: 'O link não é válido.' };
    }
    if (destino.protocol !== 'http:' && destino.protocol !== 'https:') return { ok: false, estado: 400, codigo: 'link', erro: 'O link tem de começar por http:// ou https://.' };
    const titulo = linhaUnica(corpo.titulo, LIMITES.titulo) || linhaUnica(destino.hostname + destino.pathname.replace(/\/$/, ''), LIMITES.titulo);
    let texto = '';
    try {
      texto = await ligacaoParaTexto(url);
    } catch {
      texto = '';
    }
    const conteudo = montarConteudo('Fonte: Ligação · ' + destino.href, texto, 'Link guardado como referência. O conteúdo da página não pôde ser lido automaticamente.');
    return { ok: true, titulo, conteudo, fonte: 'Ligação', lido: !!texto.trim() };
  }
  const nome = linhaUnica(corpo.nome, 200);
  const mime = typeof corpo.mime === 'string' ? corpo.mime : '';
  if (!nome || typeof corpo.base64 !== 'string' || !corpo.base64) return { ok: false, estado: 400, codigo: 'vazio', erro: 'Falta o ficheiro.' };
  const bytes = Buffer.from(corpo.base64, 'base64');
  if (!bytes.length) return { ok: false, estado: 400, codigo: 'vazio', erro: 'O ficheiro está vazio.' };
  if (bytes.length > 8_000_000) return { ok: false, estado: 413, codigo: 'grande', erro: 'O ficheiro é demasiado grande (máx. 8 MB).' };
  const fonte = tipoFicheiro(nome, mime);
  let texto = '';
  try {
    if (fonte === 'Markdown' || fonte === 'Texto') texto = bytes.toString('utf8').replace(/\0/g, '').replace(/\r\n/g, '\n');
    else if (fonte === 'Áudio' || fonte === 'Vídeo') texto = (await servico.transcrever(nome, mime || 'application/octet-stream', bytes)) || '';
    else texto = bytesParaTexto(nome, mime, bytes);
  } catch {
    texto = '';
  }
  const titulo = linhaUnica(corpo.titulo, LIMITES.titulo) || linhaUnica(nome.replace(/\.[^.]+$/, ''), LIMITES.titulo) || 'Material';
  const conteudo = montarConteudo('Fonte: ' + fonte + ' · ' + nome + ' · ' + tamanhoLegivel(bytes.length), texto, 'Ficheiro guardado como referência. O texto não pôde ser lido automaticamente.');
  return { ok: true, titulo, conteudo, fonte, lido: !!texto.trim() };
}

function resumoLocal(comportamento: string, assuntos: string[], tonalidades: number): string {
  const linhas = comportamento
    .split('\n')
    .map((l) => l.replace(/^[-*•]\s*/, '').trim())
    .filter((l) => l && !/:$/.test(l))
    .slice(0, 8);
  const partes = ['Como me devo comportar:', ...linhas.map((l) => '- ' + l)];
  partes.push('', 'O que sei ensinar: ' + assuntos.length + ' assuntos e ' + tonalidades + ' tonalidades ativos.');
  if (assuntos.length) partes.push(...assuntos.slice(0, 15).map((t) => '- ' + t), assuntos.length > 15 ? '- … e mais ' + (assuntos.length - 15) : '');
  return partes.filter((l, i, a) => !(l === '' && a[i - 1] === '')).join('\n').trim();
}

function listaItens(rep: Repertorio) {
  const nucleos = new Set(['notas', 'tom_semitom', 'escala_maior', 'tonalidades_maior', 'graus']);
  return itensRepertorio(rep).filter((i) => !estaNaLixeira(rep, i.tipo, i.id)).map((i) => {
    const copia = rep.estado.copias.some((c) => c.tipo === i.tipo && c.id === i.id);
    const origem = i.origem === 'personalizado' ? 'criado' : copia ? 'copia' : 'material';
    const baseItem = rep.base.find((b) => b.tipo === i.tipo && b.id === i.id);
    return {
      tipo: i.tipo,
      id: i.id,
      titulo: i.titulo,
      conteudo: i.conteudo,
      tituloBase: baseItem ? baseItem.titulo : i.titulo,
      conteudoBase: baseItem ? baseItem.conteudo : i.conteudo,
      origem,
      ativo: i.ativo,
      nucleo: i.tipo === 'topico' && nucleos.has(i.id),
      caracteres: i.conteudo.length,
      tokensEstimados: estimarTokens(i.conteudo.length),
    };
  });
}

async function jsonCorpo(
  req: IncomingMessage,
  res: ServerResponse,
  lerCorpo: (req: IncomingMessage, limite: number) => Promise<string>,
  limite = 120_000,
): Promise<Record<string, unknown> | null> {
  if (!String(req.headers['content-type'] || '').toLowerCase().includes('application/json')) {
    responderJson(res, 415, { ok: false, codigo: 'tipo' });
    return null;
  }
  let texto = '';
  try {
    texto = await lerCorpo(req, limite);
  } catch {
    responderJson(res, 413, { ok: false, codigo: 'grande' });
    return null;
  }
  try {
    const dados: unknown = texto ? JSON.parse(texto) : {};
    if (dados && typeof dados === 'object' && !Array.isArray(dados)) return dados as Record<string, unknown>;
  } catch {
    /* segue */
  }
  responderJson(res, 400, { ok: false, codigo: 'json' });
  return null;
}

export type { EstadoAdmin, TipoItem };
