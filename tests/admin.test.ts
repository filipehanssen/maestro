import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createServer, request, type IncomingMessage, type ServerResponse } from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, describe, expect, it } from 'vitest';
import { tratarPedido, criarServico, type ServicoAdmin } from '../server/admin-servico.js';
import { dadosContexto } from '../server/admin.js';
import { hashDe } from '../server/acesso.js';
import { analisarContexto } from '../server/analisador.js';
import { IDENTIDADE_PADRAO, identidadeEfetiva } from '../server/contexto-editavel.js';
import { blocosPrompt, montarPrompt } from '../server/prompt.js';
import { carregarRepertorio } from '../server/repertorio.js';
import { criarLivro } from '../server/versoes.js';

const pastaMd = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const raiz = mkdtempSync(path.join(os.tmpdir(), 'maestro-admin-'));
const raizVazio = mkdtempSync(path.join(os.tmpdir(), 'maestro-admin-vazio-'));
const SENHA = 'administrador-local';
const SENHA_TESTE = 'testador-local-2';

let agora = Date.UTC(2026, 5, 1, 12, 0, 0);
let chamadasResumo = 0;
let soltarResumo: ((valor: null) => void) | null = null;

const rep = carregarRepertorio({ pasta: pastaMd, caminhoEstado: path.join(raiz, 'repertorio-admin.json') });
const servico = criarServico({
  real: rep,
  raiz,
  pastaMd,
  agora: () => agora,
  pedirResumo: () =>
    new Promise((resolve) => {
      chamadasResumo += 1;
      soltarResumo = () => resolve(null);
    }),
});
servico.gravarSenhas({ admin: hashDe(SENHA), teste: hashDe(SENHA_TESTE), remoto: false });

const servicoVazio = criarServico({ real: null, raiz: raizVazio, agora: () => agora, pedirResumo: async () => null });
servicoVazio.gravarSenhas({ admin: hashDe(SENHA), teste: null, remoto: false });

async function lerCorpo(req: IncomingMessage, limite: number): Promise<string> {
  const pedacos: Buffer[] = [];
  let total = 0;
  for await (const pedaco of req) {
    const buf = Buffer.isBuffer(pedaco) ? pedaco : Buffer.from(pedaco);
    total += buf.length;
    if (total > limite) throw new Error('grande');
    pedacos.push(buf);
  }
  return Buffer.concat(pedacos).toString('utf8');
}

function ouvir(alvo: ServicoAdmin): Promise<{ porta: number; fechar: () => Promise<void> }> {
  const servidor = createServer(async (req, res) => {
    const url = new URL(req.url || '/', 'http://127.0.0.1');
    if (await tratarPedido(alvo, dadosContexto, req, res, url, lerCorpo)) return;
    res.writeHead(404).end();
  });
  return new Promise((resolve) => {
    servidor.listen(0, '127.0.0.1', () => {
      const endereco = servidor.address();
      const porta = typeof endereco === 'object' && endereco ? endereco.port : 0;
      resolve({
        porta,
        fechar: () => new Promise((ok) => servidor.close(() => ok())),
      });
    });
  });
}

const vivo = await ouvir(servico);
const vazio = await ouvir(servicoVazio);

afterAll(async () => {
  await vivo.fechar();
  await vazio.fechar();
  rmSync(raiz, { recursive: true, force: true });
  rmSync(raizVazio, { recursive: true, force: true });
});

interface Resp {
  status: number;
  headers: IncomingMessage['headers'] extends never ? never : Record<string, string | string[] | undefined>;
  json: Record<string, unknown>;
  texto: string;
  cookie: string;
}

function pedido(porta: number, metodo: string, caminho: string, op: { corpo?: unknown; cookie?: string; origem?: boolean; fwd?: string } = {}): Promise<Resp> {
  return new Promise((resolve, reject) => {
    const dados = op.corpo === undefined ? '' : JSON.stringify(op.corpo);
    const headers: Record<string, string> = { Accept: 'application/json', 'X-Forwarded-For': op.fwd || 'cliente-base' };
    if (op.origem !== false) headers.Origin = 'http://127.0.0.1:' + porta;
    if (op.corpo !== undefined) headers['Content-Type'] = 'application/json';
    if (op.cookie) headers.Cookie = op.cookie;
    if (dados) headers['Content-Length'] = String(Buffer.byteLength(dados));
    const req = request(
      { hostname: '127.0.0.1', port: porta, method: metodo, path: caminho, headers },
      (res) => {
        const pedacos: Buffer[] = [];
        res.on('data', (p) => pedacos.push(p));
        res.on('end', () => {
          const texto = Buffer.concat(pedacos).toString('utf8');
          let json: Record<string, unknown> = {};
          try { json = texto ? JSON.parse(texto) : {}; } catch { json = {}; }
          const bruto = res.headers['set-cookie'];
          const setCookie = Array.isArray(bruto) ? bruto[0] : bruto || '';
          const cookie = setCookie.startsWith('maestro_admin=') ? setCookie.split(';')[0] : op.cookie || '';
          resolve({ status: res.statusCode || 0, headers: res.headers, json, texto, cookie });
        });
      },
    );
    req.on('error', reject);
    if (dados) req.write(dados);
    req.end();
  });
}

async function entrar(porta: number, palavra: string, fwd = 'cliente-ok'): Promise<string> {
  const r = await pedido(porta, 'POST', '/api/admin/entrar', { corpo: { palavraPasse: palavra }, fwd });
  expect(r.status).toBe(200);
  expect(r.json.ok).toBe(true);
  return r.cookie;
}

describe('login, sessão e origem', () => {
  it('sem sessão, a página é 401 e as rotas de dados não devolvem o repertório', async () => {
    const pagina = await pedido(vivo.porta, 'GET', '/admin', { origem: false });
    expect(pagina.status).toBe(401);
    expect(pagina.texto).toContain('Administração do Maestro');
    expect(pagina.texto).not.toContain('MATERIAL PEDAGÓGICO');
    expect(pagina.texto).not.toContain('XAI_API_KEY');
    const api = await pedido(vivo.porta, 'GET', '/api/admin/contexto', { origem: false });
    expect(api.status).toBe(401);
    expect(api.json).toEqual({ ok: false, codigo: 'sem_sessao' });
    const repertorio = await pedido(vivo.porta, 'GET', '/api/admin/repertorio', { origem: false });
    expect(repertorio.status).toBe(401);
    expect(repertorio.json.codigo).toBe('sem_sessao');
  });

  it('palavra-passe errada tem a mesma resposta, e a certa traz cookie HttpOnly', async () => {
    const a = await pedido(vivo.porta, 'POST', '/api/admin/entrar', { corpo: { palavraPasse: 'errada-admin-1' }, fwd: 'tempo-a' });
    const b = await pedido(vivo.porta, 'POST', '/api/admin/entrar', { corpo: { palavraPasse: 'errada-teste-2' }, fwd: 'tempo-b' });
    expect(a.status).toBe(401);
    expect(b.status).toBe(401);
    expect(a.json).toEqual(b.json);
    expect(a.json).toEqual({ ok: false, codigo: 'palavra' });
    const certa = await pedido(vivo.porta, 'POST', '/api/admin/entrar', { corpo: { palavraPasse: SENHA }, fwd: 'tempo-ok' });
    const bolo = String(certa.headers['set-cookie']);
    expect(bolo).toContain('HttpOnly');
    expect(bolo).toContain('SameSite=Strict');
    expect(bolo).not.toContain('Secure');
    expect(certa.json.perfil).toBe('admin');
  });

  it('cinco erros bloqueiam só esse cliente e a espera seguinte dobra', async () => {
    for (let i = 0; i < 4; i++) {
      const r = await pedido(vivo.porta, 'POST', '/api/admin/entrar', { corpo: { palavraPasse: 'nao-serve' }, fwd: 'bloqueio-a' });
      expect(r.status).toBe(401);
    }
    const quinto = await pedido(vivo.porta, 'POST', '/api/admin/entrar', { corpo: { palavraPasse: 'nao-serve' }, fwd: 'bloqueio-a' });
    expect(quinto.status).toBe(429);
    expect(quinto.json.codigo).toBe('bloqueio');
    expect(Number(quinto.json.segundos)).toBeGreaterThanOrEqual(60);
    const outro = await pedido(vivo.porta, 'POST', '/api/admin/entrar', { corpo: { palavraPasse: 'nao-serve' }, fwd: 'bloqueio-b' });
    expect(outro.status).toBe(401);
    agora += 61_000;
    const dobrou = await pedido(vivo.porta, 'POST', '/api/admin/entrar', { corpo: { palavraPasse: 'nao-serve' }, fwd: 'bloqueio-a' });
    expect(dobrou.status).toBe(429);
    expect(Number(dobrou.json.segundos)).toBeGreaterThanOrEqual(120);
    agora += 200_000;
    const cookie = await entrar(vivo.porta, SENHA, 'bloqueio-b');
    const eu = await pedido(vivo.porta, 'GET', '/api/admin/eu', { cookie, origem: false });
    expect(eu.json.perfil).toBe('admin');
    const saiu = await pedido(vivo.porta, 'POST', '/api/admin/sair', { cookie });
    expect(saiu.status).toBe(200);
    expect(String(saiu.headers['set-cookie'])).toContain('Max-Age=0');
    const depois = await pedido(vivo.porta, 'GET', '/api/admin/eu', { cookie: saiu.cookie, origem: false });
    expect(depois.status).toBe(401);
  });

  it('alterações sem origem são recusadas', async () => {
    const cookie = await entrar(vivo.porta, SENHA, 'origem');
    const sem = await pedido(vivo.porta, 'POST', '/api/admin/contexto', { cookie, origem: false, corpo: { versaoBase: 1, contexto: { quem: 'x', regras: [] } }, fwd: 'origem' });
    expect(sem.status).toBe(403);
    expect(sem.json.codigo).toBe('origem');
  });

  it('o 503 do material só aparece depois de entrar', async () => {
    const antes = await pedido(vazio.porta, 'GET', '/api/admin/repertorio', { origem: false, fwd: 'vazio' });
    expect(antes.status).toBe(401);
    const cookie = await entrar(vazio.porta, SENHA, 'vazio');
    const ctx = await pedido(vazio.porta, 'GET', '/api/admin/contexto', { cookie, origem: false, fwd: 'vazio' });
    expect(ctx.status).toBe(200);
    expect(ctx.json.material).toBe(false);
    const reposta = await pedido(vazio.porta, 'GET', '/api/admin/repertorio', { cookie, origem: false, fwd: 'vazio' });
    expect(reposta.status).toBe(503);
    expect(reposta.json.codigo).toBe('material');
  });
});

describe('contexto, cópia e versões', () => {
  it('guardar o contexto muda o prompt do chat sem reiniciar', async () => {
    const cookie = await entrar(vivo.porta, SENHA, 'contexto');
    const antes = await pedido(vivo.porta, 'GET', '/api/admin/contexto', { cookie, origem: false, fwd: 'contexto' });
    const ctx = antes.json.contexto as { quem: string; regras: { id: string; texto: string }[] };
    const quem = 'És o Maestro, professor da frase única de teste.';
    const gravado = await pedido(vivo.porta, 'POST', '/api/admin/contexto', {
      cookie,
      fwd: 'contexto',
      corpo: { versaoBase: antes.json.versaoBase, nome: 'Primeira aula', contexto: { quem, regras: ctx.regras } },
    });
    expect(gravado.status).toBe(200);
    expect(montarPrompt(rep, 'pt-PT', 'teclado')).toContain(quem);
    expect(blocosPrompt(rep, 'pt-PT', 'teclado').identidade).toContain(quem);
    const lista = await pedido(vivo.porta, 'GET', '/api/admin/versoes', { cookie, origem: false, fwd: 'contexto' });
    const versoes = lista.json.versoes as { nome: string | null; saiuEm: string | null; autor: string }[];
    expect(versoes[0].nome).toBe('Primeira aula');
    expect(versoes[0].saiuEm).toBeNull();
    expect(versoes.some((v) => v.saiuEm)).toBe(true);
    const nome = await pedido(vivo.porta, 'POST', '/api/admin/versoes/' + gravado.json.versaoId + '/nome', { cookie, fwd: 'contexto', corpo: { nome: 'Antes dos modos' } });
    expect(nome.status).toBe(200);
    const outra = await pedido(vivo.porta, 'GET', '/api/admin/versoes', { cookie, origem: false, fwd: 'contexto' });
    expect((outra.json.versoes as unknown[]).length).toBe(versoes.length);
  });

  it('a cópia editável não escreve nos ficheiros de material e volta ao original', async () => {
    const um = path.join(pastaMd, '01-material-pedagogico.md');
    const dois = path.join(pastaMd, '02-demonstracoes.md');
    const hash = (f: string) => createHash('sha256').update(readFileSync(f)).digest('hex');
    const h1 = hash(um);
    const h2 = hash(dois);
    expect(h1).toBe('8fb792876fc068da0a55beca381fb62e94f3ee957bbae91ecfc51e26f642c6bc');
    expect(h2).toBe('1ae2ca1e39c8d19ebf43ce590cd483a6ceb7e9dbb78eed975e35e3f915909c59');
    const cookie = await entrar(vivo.porta, SENHA, 'copia');
    const lista = await pedido(vivo.porta, 'GET', '/api/admin/repertorio', { cookie, origem: false, fwd: 'copia' });
    const item = (lista.json.itens as { id: string; tipo: string; titulo: string; conteudo: string }[]).find((i) => i.id === 'triades');
    expect(item).toBeTruthy();
    const gravado = await pedido(vivo.porta, 'POST', '/api/admin/repertorio/copia', {
      cookie,
      fwd: 'copia',
      corpo: { versaoBase: lista.json.versaoBase, tipo: 'topico', id: 'triades', titulo: item!.titulo, conteudo: item!.conteudo + '\n\nNota de teste da cópia.' },
    });
    expect(gravado.status).toBe(200);
    expect(hash(um)).toBe(h1);
    expect(hash(dois)).toBe(h2);
    const depois = await pedido(vivo.porta, 'GET', '/api/admin/repertorio', { cookie, origem: false, fwd: 'copia' });
    const copia = (depois.json.itens as { id: string; origem: string; conteudo: string }[]).find((i) => i.id === 'triades');
    expect(copia?.origem).toBe('copia');
    expect(copia?.conteudo).toContain('Nota de teste da cópia.');
    const voltou = await pedido(vivo.porta, 'POST', '/api/admin/repertorio/original', {
      cookie,
      fwd: 'copia',
      corpo: { versaoBase: depois.json.versaoBase, tipo: 'topico', id: 'triades' },
    });
    expect(voltou.status).toBe(200);
    expect(hash(um)).toBe(h1);
    const final = await pedido(vivo.porta, 'GET', '/api/admin/repertorio', { cookie, origem: false, fwd: 'copia' });
    const original = (final.json.itens as { id: string; origem: string; conteudo: string }[]).find((i) => i.id === 'triades');
    expect(original?.origem).toBe('material');
    expect(original?.conteudo).not.toContain('Nota de teste da cópia.');
  });

  it('desfaz dentro da janela, recusa fora dela, e trata o conflito', async () => {
    const cookie = await entrar(vivo.porta, SENHA, 'versoes');
    const atual = await pedido(vivo.porta, 'GET', '/api/admin/contexto', { cookie, origem: false, fwd: 'versoes' });
    const ctx = atual.json.contexto as { quem: string; regras: { id: string; texto: string }[] };
    const base = Number(atual.json.versaoBase);
    const primeiro = await pedido(vivo.porta, 'POST', '/api/admin/contexto', {
      cookie,
      fwd: 'versoes',
      corpo: { versaoBase: base, contexto: { quem: 'Quem da versão A para o teste.', regras: ctx.regras } },
    });
    expect(primeiro.status).toBe(200);
    const desfeito = await pedido(vivo.porta, 'POST', '/api/admin/desfazer', { cookie, fwd: 'versoes', corpo: { versaoId: primeiro.json.versaoId } });
    expect(desfeito.status).toBe(200);
    expect(montarPrompt(rep, 'pt-PT', 'teclado')).not.toContain('Quem da versão A para o teste.');
    const outra = await pedido(vivo.porta, 'GET', '/api/admin/contexto', { cookie, origem: false, fwd: 'versoes' });
    const criada = await pedido(vivo.porta, 'POST', '/api/admin/contexto', {
      cookie,
      fwd: 'versoes',
      corpo: { versaoBase: outra.json.versaoBase, contexto: { quem: 'Quem que já não dá para desfazer.', regras: ctx.regras } },
    });
    agora += 20_000;
    const tarde = await pedido(vivo.porta, 'POST', '/api/admin/desfazer', { cookie, fwd: 'versoes', corpo: { versaoId: criada.json.versaoId } });
    expect(tarde.status).toBe(400);
    expect(montarPrompt(rep, 'pt-PT', 'teclado')).toContain('Quem que já não dá para desfazer.');
    const conflito = await pedido(vivo.porta, 'POST', '/api/admin/contexto', {
      cookie,
      fwd: 'versoes',
      corpo: { versaoBase: base, contexto: { quem: 'Quem da tentativa em conflito.', regras: ctx.regras } },
    });
    expect(conflito.status).toBe(409);
    expect(conflito.json.codigo).toBe('conflito');
    expect(montarPrompt(rep, 'pt-PT', 'teclado')).not.toContain('Quem da tentativa em conflito.');
    const porCima = await pedido(vivo.porta, 'POST', '/api/admin/contexto', {
      cookie,
      fwd: 'versoes',
      corpo: { versaoBase: base, forcar: true, contexto: { quem: 'Quem gravado por cima.', regras: ctx.regras } },
    });
    expect(porCima.status).toBe(200);
    const historico = await pedido(vivo.porta, 'GET', '/api/admin/versoes', { cookie, origem: false, fwd: 'versoes' });
    const guardada = await pedido(vivo.porta, 'GET', '/api/admin/versoes/' + criada.json.versaoId, { cookie, origem: false, fwd: 'versoes' });
    expect((guardada.json.contexto as { quem: string }).quem).toContain('Quem que já não dá para desfazer.');
    const antiga = (historico.json.versoes as { id: number; saiuEm: string | null }[]).find((v) => v.saiuEm);
    expect(antiga).toBeTruthy();
    const restaurada = await pedido(vivo.porta, 'POST', '/api/admin/versoes/' + antiga!.id + '/restaurar', {
      cookie,
      fwd: 'versoes',
      corpo: { versaoBase: porCima.json.versaoBase },
    });
    expect(restaurada.status).toBe(200);
    expect(restaurada.json.versaoId).not.toBe(antiga!.id);
    const final = await pedido(vivo.porta, 'GET', '/api/admin/versoes', { cookie, origem: false, fwd: 'versoes' });
    expect((final.json.versoes as { id: number }[]).some((v) => v.id === antiga!.id)).toBe(true);
  });

  it('o resumo chega depois de guardar e cai no resumo simples se a API falhar', async () => {
    const cookie = await entrar(vivo.porta, SENHA, 'resumo');
    const atual = await pedido(vivo.porta, 'GET', '/api/admin/contexto', { cookie, origem: false, fwd: 'resumo' });
    const ctx = atual.json.contexto as { quem: string; regras: { id: string; texto: string }[] };
    chamadasResumo = 0;
    const gravado = await pedido(vivo.porta, 'POST', '/api/admin/contexto', {
      cookie,
      fwd: 'resumo',
      corpo: { versaoBase: atual.json.versaoBase, contexto: { quem: 'Quem enquanto o resumo ainda não chegou.', regras: ctx.regras } },
    });
    expect(gravado.status).toBe(200);
    expect(chamadasResumo).toBe(1);
    const aGerar = await pedido(vivo.porta, 'GET', '/api/admin/versoes', { cookie, origem: false, fwd: 'resumo' });
    const cabeca = (aGerar.json.versoes as { resumo: { estado: string } }[])[0];
    expect(cabeca.resumo.estado).toBe('a_gerar');
    soltarResumo?.(null);
    await new Promise((r) => setTimeout(r, 30));
    const falhou = await pedido(vivo.porta, 'GET', '/api/admin/versoes', { cookie, origem: false, fwd: 'resumo' });
    const depois = (falhou.json.versoes as { resumo: { estado: string; simples: { mudou: string[] } } }[])[0];
    expect(depois.resumo.estado).toBe('falhou');
    expect(depois.resumo.simples.mudou.length).toBeGreaterThan(0);
    const igual = await pedido(vivo.porta, 'POST', '/api/admin/contexto', {
      cookie,
      fwd: 'resumo',
      corpo: { versaoBase: gravado.json.versaoBase, contexto: { quem: 'Quem enquanto o resumo ainda não chegou.', regras: ctx.regras } },
    });
    expect(igual.status).toBe(200);
    expect(chamadasResumo).toBe(1);
    const sem = await pedido(vivo.porta, 'GET', '/api/admin/versoes', { cookie, origem: false, fwd: 'resumo' });
    expect((sem.json.versoes as { resumo: { estado: string } }[])[0].resumo.estado).toBe('sem_diferencas');
  });
});

describe('ambiente de teste', () => {
  it('o acesso de teste não mexe no Maestro real e a reposição avisa a sessão aberta', async () => {
    const admin = await entrar(vivo.porta, SENHA, 'iso-admin');
    const teste = await entrar(vivo.porta, SENHA_TESTE, 'iso-teste');
    const baseTeste = await pedido(vivo.porta, 'GET', '/api/admin/contexto', { cookie: teste, origem: false, fwd: 'iso-teste' });
    const ctx = baseTeste.json.contexto as { quem: string; regras: { id: string; texto: string }[] };
    const mudou = await pedido(vivo.porta, 'POST', '/api/admin/contexto', {
      cookie: teste,
      fwd: 'iso-teste',
      corpo: { versaoBase: baseTeste.json.versaoBase, contexto: { quem: 'Quem só existe no ambiente de teste.', regras: ctx.regras } },
    });
    expect(mudou.status).toBe(200);
    expect(montarPrompt(rep, 'pt-PT', 'teclado')).not.toContain('Quem só existe no ambiente de teste.');
    const real = await pedido(vivo.porta, 'GET', '/api/admin/contexto', { cookie: admin, origem: false, fwd: 'iso-admin' });
    expect(JSON.stringify(real.json.contexto)).not.toContain('Quem só existe no ambiente de teste.');
    const proibido = await pedido(vivo.porta, 'POST', '/api/admin/senhas', { cookie: teste, fwd: 'iso-teste', corpo: { atual: SENHA, nova: 'outra-senha-longa', alvo: 'teste' } });
    expect(proibido.status).toBe(403);
    const repor = await pedido(vivo.porta, 'POST', '/api/admin/teste/repor', { cookie: admin, fwd: 'iso-admin', corpo: {} });
    expect(repor.status).toBe(200);
    const aviso = await pedido(vivo.porta, 'GET', '/api/admin/eu', { cookie: teste, origem: false, fwd: 'iso-teste' });
    expect(aviso.json.avisoReposicao).toBeTruthy();
    const limpo = await pedido(vivo.porta, 'GET', '/api/admin/contexto', { cookie: teste, origem: false, fwd: 'iso-teste' });
    expect(JSON.stringify(limpo.json.contexto)).not.toContain('Quem só existe no ambiente de teste.');
    expect(montarPrompt(rep, 'pt-PT', 'teclado')).not.toContain('Quem só existe no ambiente de teste.');
  });
});

describe('analisador e migração', () => {
  it('aceita um rascunho, devolve códigos e não grava', () => {
    const antes = montarPrompt(rep, 'pt-PT', 'teclado');
    const leitura = analisarContexto(rep, 'pt-PT', 'teclado', {
      quem: 'És o Maestro, um professor de música.',
      regras: [{ id: 'nova', texto: 'Sorri e conta uma anedota antes de responder.' }],
    });
    expect(leitura.achados.some((a) => a.codigo === 'regra_nao_reconhecida')).toBe(true);
    expect(leitura.lacunas.itens.some((l) => l.texto.includes('regra_nao_reconhecida'))).toBe(false);
    const fora = analisarContexto(rep, 'pt-PT', 'teclado', { itens: [{ tipo: 'topico', id: 'escala_maior', ativo: false }] });
    expect(fora.achados.some((a) => a.codigo === 'topico_base_fora' && a.vars.id === 'escala_maior')).toBe(true);
    expect(fora.lacunas.itens.some((l) => /escala_maior/.test(l.texto))).toBe(true);
    expect(montarPrompt(rep, 'pt-PT', 'teclado')).toBe(antes);
  });

  it('lê um repertorio-admin.json antigo sem cópias nem contexto', () => {
    const pasta = mkdtempSync(path.join(os.tmpdir(), 'maestro-migra-'));
    const estado = path.join(pasta, 'repertorio-admin.json');
    writeFileSync(estado, JSON.stringify({ desativados: { topicos: ['triades'], tonalidades: [] }, extras: [{ tipo: 'topico', id: 'extra_velho', titulo: 'Extra velho', conteudo: 'Texto do extra antigo.' }] }));
    const antigo = carregarRepertorio({ pasta: pastaMd, caminhoEstado: estado });
    expect(antigo.estado.copias).toEqual([]);
    expect(antigo.estado.contexto).toBeUndefined();
    expect(antigo.estado.extras.map((e) => e.id)).toContain('extra_velho');
    expect(antigo.estado.desativados.topicos).toContain('triades');
    expect(identidadeEfetiva(antigo)).toBe(IDENTIDADE_PADRAO);
    rmSync(pasta, { recursive: true, force: true });
  });

  it('o limite diário de resumos do teste usa o resumo simples', async () => {
    const livro = criarLivro({
      caminho: null,
      agora: () => Date.UTC(2026, 5, 2),
      limiteResumosDia: 1,
      pedirResumo: async () => ({ pt: { entrou: ['uma'], saiu: [], mudou: [] }, en: { entrou: ['one'], saiu: [], mudou: [] } }),
    });
    const primeiro = { ...rep, estado: structuredClone(rep.estado) };
    primeiro.estado.contexto = { quem: 'Primeiro quem do limite diário.', regras: [{ id: 'a', texto: 'Regra do primeiro resumo.', avancada: false }] };
    livro.registar(rep, primeiro, 'teste', null);
    await new Promise((r) => setTimeout(r, 30));
    const segundoEstado = structuredClone(primeiro.estado);
    segundoEstado.contexto = { quem: 'Segundo quem do limite diário.', regras: [{ id: 'a', texto: 'Regra do segundo resumo.', avancada: false }] };
    const segundo = livro.registar(primeiro, { ...primeiro, estado: segundoEstado }, 'teste', null);
    expect(segundo.resumo.estado).toBe('simples');
    expect(segundo.resumo.motivo).toBe('limite');
  });
});

describe('acesso remoto', () => {
  it('recusa um aparelho de fora até a opção estar ligada', async () => {
    const pedidoFalso = async (remoto: boolean) => {
      servico.gravarSenhas({ ...servico.lerSenhas(), remoto });
      let estado = 0;
      let corpo = '';
      const res = {
        writeHead(codigo: number) { estado = codigo; return res; },
        end(b?: string) { corpo = b || ''; },
      };
      const req = { method: 'GET', headers: {}, socket: { remoteAddress: '10.1.2.3' } };
      await tratarPedido(servico, dadosContexto, req as unknown as IncomingMessage, res as unknown as ServerResponse, new URL('http://127.0.0.1/admin'), lerCorpo);
      return { estado, corpo };
    };
    const fechado = await pedidoFalso(false);
    expect(fechado.estado).toBe(403);
    const aberto = await pedidoFalso(true);
    expect(aberto.estado).toBe(401);
    servico.gravarSenhas({ ...servico.lerSenhas(), remoto: false });
  });
});

describe('inspeção do prompt (só leitura)', () => {
  it('monta o prompt do rascunho sem gravar nada', async () => {
    const cookie = await entrar(vivo.porta, SENHA, 'cliente-inspecao');
    const atual = await pedido(vivo.porta, 'GET', '/api/admin/contexto', { cookie, fwd: 'cliente-inspecao' });
    expect(atual.status).toBe(200);
    const ctx = atual.json.contexto as { quem: string; regras: { id: string; texto: string }[] };
    const itens = (atual.json.itens as { tipo: string; id: string; titulo: string; conteudo: string; ativo: boolean }[]).filter((i) => i.tipo === 'topico');
    const rascunho = {
      contexto: { quem: 'Quem só existe na inspeção.', regras: ctx.regras },
      assuntos: itens.map((i) => ({ id: i.id, titulo: i.titulo, conteudo: i.conteudo, ativo: i.ativo, novo: false })),
      lixeira: atual.json.lixeira,
      painel: atual.json.painel,
      instrucoes: '',
    };
    const r = await pedido(vivo.porta, 'POST', '/api/admin/inspecionar', { cookie, fwd: 'cliente-inspecao', corpo: { idioma: 'pt-PT', instrumento: 'guitarra', rascunho } });
    expect(r.status).toBe(200);
    expect(r.json.rascunho).toBe(true);
    const blocos = r.json.blocos as { identidade: string; completo: string; contextoSessao: string };
    expect(blocos.identidade).toContain('Quem só existe na inspeção.');
    expect(blocos.contextoSessao).toContain('guitarra');
    expect(montarPrompt(rep, 'pt-PT', 'teclado')).not.toContain('Quem só existe na inspeção.');
    const guardado = await pedido(vivo.porta, 'GET', '/api/admin/contexto', { cookie, fwd: 'cliente-inspecao' });
    expect(JSON.stringify(guardado.json.contexto)).not.toContain('Quem só existe na inspeção.');
    const emUso = await pedido(vivo.porta, 'POST', '/api/admin/inspecionar', { cookie, fwd: 'cliente-inspecao', corpo: { idioma: 'en', instrumento: 'teclado' } });
    expect(emUso.json.rascunho).toBe(false);
    expect((emUso.json.blocos as { completo: string }).completo).not.toContain('Quem só existe na inspeção.');
  });
});

describe('ecrã simples de 3 colunas', () => {
  it('grava o comportamento numa versão nova e recusa texto vazio', async () => {
    const fwd = 'cliente-simples-1';
    const cookie = await entrar(vivo.porta, SENHA, fwd);
    const atual = await pedido(vivo.porta, 'GET', '/api/admin/contexto', { cookie, fwd });
    const base = atual.json.versaoBase as number;
    const vazio = await pedido(vivo.porta, 'POST', '/api/admin/comportamento', { cookie, fwd, corpo: { texto: '   ', versaoBase: base } });
    expect(vazio.status).toBe(400);
    const r = await pedido(vivo.porta, 'POST', '/api/admin/comportamento', { cookie, fwd, corpo: { texto: 'És o Maestro do ecrã simples.', versaoBase: base, nome: 'Consolidação' } });
    expect(r.status).toBe(200);
    expect(r.json.versaoBase).toBeGreaterThan(base);
    const depois = await pedido(vivo.porta, 'GET', '/api/admin/contexto', { cookie, fwd });
    expect(depois.json.comportamentoTexto).toBe('És o Maestro do ecrã simples.');
    expect(montarPrompt(rep, 'pt-PT', 'teclado')).toContain('És o Maestro do ecrã simples.');
    const conflito = await pedido(vivo.porta, 'POST', '/api/admin/comportamento', { cookie, fwd, corpo: { texto: 'Outro texto.', versaoBase: base } });
    expect(conflito.status).toBe(409);
    const versoes = await pedido(vivo.porta, 'GET', '/api/admin/versoes', { cookie, fwd });
    expect((versoes.json.versoes as { id: number; nome: string | null }[]).some((v) => v.id === r.json.versaoBase && v.nome === 'Consolidação')).toBe(true);
  });

  it('acrescenta ficheiros e links ao repertório, e o item vai para a lixeira e volta', async () => {
    const fwd = 'cliente-simples-2';
    const cookie = await entrar(vivo.porta, SENHA, fwd);
    let base = (await pedido(vivo.porta, 'GET', '/api/admin/contexto', { cookie, fwd })).json.versaoBase as number;
    const md = Buffer.from('# Escala menor\n\nA escala menor natural.\n', 'utf8').toString('base64');
    const a = await pedido(vivo.porta, 'POST', '/api/admin/repertorio/material', { cookie, fwd, corpo: { nome: 'escala-menor-simples.md', mime: 'text/markdown', base64: md, versaoBase: base } });
    expect(a.status).toBe(200);
    const item = a.json.item as { id: string; titulo: string; fonte: string; lido: boolean };
    expect(item.fonte).toBe('Markdown');
    expect(item.lido).toBe(true);
    base = a.json.versaoBase as number;
    const lista = await pedido(vivo.porta, 'GET', '/api/admin/repertorio', { cookie, fwd });
    const criado = (lista.json.itens as { id: string; conteudo: string }[]).find((i) => i.id === item.id);
    expect(criado?.conteudo.split('\n')[0]).toMatch(/^Fonte: Markdown · escala-menor-simples\.md · \d+ B$/);
    expect(criado?.conteudo).toContain('A escala menor natural.');
    const video = await pedido(vivo.porta, 'POST', '/api/admin/repertorio/material', { cookie, fwd, corpo: { nome: 'aula.mp4', mime: 'video/mp4', base64: Buffer.from('xx').toString('base64'), versaoBase: base } });
    expect(video.status).toBe(200);
    expect((video.json.item as { lido: boolean; fonte: string }).fonte).toBe('Vídeo');
    expect((video.json.item as { lido: boolean }).lido).toBe(false);
    base = video.json.versaoBase as number;
    const link = await pedido(vivo.porta, 'POST', '/api/admin/repertorio/material', { cookie, fwd, corpo: { url: 'http://127.0.0.1:1/nada', titulo: 'Link de teste simples', versaoBase: base } });
    expect(link.status).toBe(200);
    expect((link.json.item as { titulo: string }).titulo).toBe('Link de teste simples');
    base = link.json.versaoBase as number;
    const mau = await pedido(vivo.porta, 'POST', '/api/admin/repertorio/material', { cookie, fwd, corpo: { url: 'ftp://x', versaoBase: base } });
    expect(mau.status).toBe(400);
    const apagar = await pedido(vivo.porta, 'POST', '/api/admin/repertorio/apagar', { cookie, fwd, corpo: { tipo: 'topico', id: item.id, versaoBase: base } });
    expect(apagar.status).toBe(200);
    const voltar = await pedido(vivo.porta, 'POST', '/api/admin/lixeira/restaurar', { cookie, fwd, corpo: { tipo: 'topico', id: item.id, versaoBase: apagar.json.versaoBase } });
    expect(voltar.status).toBe(200);
  });

  it('mostra o que o Maestro entendeu sem gravar nada', async () => {
    const fwd = 'cliente-simples-3';
    const cookie = await entrar(vivo.porta, SENHA, fwd);
    const antes = (await pedido(vivo.porta, 'GET', '/api/admin/contexto', { cookie, fwd })).json.versaoBase;
    const r = await pedido(vivo.porta, 'POST', '/api/admin/entender', { cookie, fwd, corpo: { comportamento: 'Fala devagar.\n- Usa frases curtas.' } });
    expect(r.status).toBe(200);
    expect(r.json.modo).toBe('resumo');
    expect(r.json.texto).toContain('Fala devagar.');
    expect(r.json.texto).toContain('Usa frases curtas.');
    expect(r.json.assuntos as number).toBeGreaterThan(0);
    const depois = (await pedido(vivo.porta, 'GET', '/api/admin/contexto', { cookie, fwd })).json.versaoBase;
    expect(depois).toBe(antes);
  });
});

describe('ajustes do ecrã simples', () => {
  it('apaga de vez uma versão antiga e protege a versão em uso', async () => {
    const fwd = 'cliente-ajustes-1';
    const cookie = await entrar(vivo.porta, SENHA, fwd);
    let base = (await pedido(vivo.porta, 'GET', '/api/admin/contexto', { cookie, fwd })).json.versaoBase as number;
    const a = await pedido(vivo.porta, 'POST', '/api/admin/comportamento', { cookie, fwd, corpo: { texto: 'Versão A para apagar.', versaoBase: base } });
    expect(a.status).toBe(200);
    const antiga = a.json.versaoBase as number;
    const b = await pedido(vivo.porta, 'POST', '/api/admin/comportamento', { cookie, fwd, corpo: { texto: 'Versão B em uso.', versaoBase: antiga } });
    base = b.json.versaoBase as number;
    const emUso = await pedido(vivo.porta, 'POST', '/api/admin/versoes/apagar', { cookie, fwd, corpo: { versaoId: base } });
    expect(emUso.status).toBe(400);
    expect(emUso.json.codigo).toBe('em_uso');
    const ok = await pedido(vivo.porta, 'POST', '/api/admin/versoes/apagar', { cookie, fwd, corpo: { versaoId: antiga } });
    expect(ok.status).toBe(200);
    const lista = await pedido(vivo.porta, 'GET', '/api/admin/versoes', { cookie, fwd });
    const ids = (lista.json.versoes as { id: number }[]).map((v) => v.id);
    expect(ids).not.toContain(antiga);
    expect(ids).toContain(base);
    const nada = await pedido(vivo.porta, 'POST', '/api/admin/versoes/apagar', { cookie, fwd, corpo: { versaoId: 999999 } });
    expect(nada.status).toBe(404);
    const livro = JSON.parse(readFileSync(path.join(raiz, 'admin-versoes.json'), 'utf8')) as { versoes: { id: number }[] };
    expect(livro.versoes.map((v) => v.id)).not.toContain(antiga);
  });

  it('o estudo fica gravado e o consolidar grava o que o Maestro entendeu', async () => {
    const fwd = 'cliente-ajustes-2';
    const cookie = await entrar(vivo.porta, SENHA, fwd);
    const e = await pedido(vivo.porta, 'POST', '/api/admin/entender', { cookie, fwd, corpo: { comportamento: 'Ensina com calma estudada.' } });
    expect(e.status).toBe(200);
    expect(e.json.gravado).toBe(true);
    const ctx = await pedido(vivo.porta, 'GET', '/api/admin/contexto', { cookie, fwd });
    const estudo = ctx.json.estudo as { texto: string; consolidadoEm: string | null; em: string };
    expect(estudo.texto).toContain('Ensina com calma estudada.');
    expect(estudo.consolidadoEm).toBeNull();
    expect(JSON.parse(readFileSync(path.join(raiz, 'repertorio-admin.json'), 'utf8')).estudo.texto).toBe(estudo.texto);
    const c = await pedido(vivo.porta, 'POST', '/api/admin/comportamento', { cookie, fwd, corpo: { texto: 'Texto cru da coluna 1.', usarEstudo: true, versaoBase: ctx.json.versaoBase } });
    expect(c.status).toBe(200);
    expect(c.json.deEstudo).toBe(true);
    expect(c.json.texto).toBe(estudo.texto);
    const depois = await pedido(vivo.porta, 'GET', '/api/admin/contexto', { cookie, fwd });
    expect(depois.json.comportamentoTexto).toBe(estudo.texto);
    expect((depois.json.estudo as { consolidadoEm: string | null }).consolidadoEm).toBeTruthy();
    expect(montarPrompt(rep, 'pt-PT', 'teclado')).toContain(estudo.texto);
  });

  it('a personalidade entra no prompt depois das regras fixas de tocar', () => {
    const b = blocosPrompt(rep, 'pt-PT', 'teclado');
    expect(b.completo.startsWith(b.regrasTocar)).toBe(true);
    expect(b.completo.indexOf(b.identidade)).toBeGreaterThan(b.completo.indexOf(b.regrasTocar));
    expect(b.completo.indexOf(b.identidade)).toBeLessThan(b.completo.indexOf(b.indiceRepertorio));
  });
});
