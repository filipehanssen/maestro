import { createReadStream, existsSync, statSync } from 'node:fs';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import path from 'node:path';
import { tratarAdmin } from './admin.js';
import { criarServico, pedirResumoXai, pedirSugestaoXai } from './admin-servico.js';
import { destilarXai, transcreverXai } from './estudar.js';
import { lerEpoch } from './memoria-conversa.js';
import { conversar } from './chat.js';
import { configuracao, raizProjeto } from './env.js';
import { carregarRepertorio, type Repertorio } from './repertorio.js';
import { sintetizar } from './voz.js';

const cfg = configuracao();
const modoApi = process.env.MODO === 'api';
const anfitriao = process.env.HOST || '127.0.0.1';
const porta = modoApi ? 3001 : cfg.porta;
let repertorio: Repertorio | null = null;
try {
  repertorio = carregarRepertorio();
} catch {
  console.log('Não encontrei o material em ../01-material-pedagogico.md e ../02-demonstracoes.md.');
}
const admin = criarServico({
  real: repertorio,
  pedirResumo: pedirResumoXai(cfg.chave, cfg.modelo),
  sugerir: pedirSugestaoXai(cfg.chave, cfg.modelo),
  estudar: destilarXai(cfg.chave, cfg.modelo),
  transcrever: transcreverXai(cfg.chave),
});

const minutos: number[] = [];
let dia = new Date().toISOString().slice(0, 10);
let pedidosDia = 0;

function permitir(): 'ok' | 'limite' | 'limite_dia' {
  const hoje = new Date().toISOString().slice(0, 10);
  if (hoje !== dia) {
    dia = hoje;
    pedidosDia = 0;
  }
  const agora = Date.now();
  while (minutos.length && agora - minutos[0] > 60_000) minutos.shift();
  if (minutos.length >= cfg.limiteMinuto) return 'limite';
  if (pedidosDia >= cfg.limiteDia) return 'limite_dia';
  minutos.push(agora);
  pedidosDia += 1;
  return 'ok';
}

function enviar(res: ServerResponse, evento: string, dados: unknown) {
  res.write(`event: ${evento}\ndata: ${JSON.stringify(dados)}\n\n`);
}

async function lerCorpo(req: IncomingMessage, limite: number): Promise<string> {
  const pedacos: Buffer[] = [];
  let total = 0;
  for await (const pedaco of req) {
    const buf = Buffer.isBuffer(pedaco) ? pedaco : Buffer.from(pedaco);
    total += buf.length;
    if (total > limite) throw Object.assign(new Error('grande'), { codigo: 'pedido_grande' });
    pedacos.push(buf);
  }
  return Buffer.concat(pedacos).toString('utf8');
}

const TIPOS: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.json': 'application/json',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
};

function servirEstatico(req: IncomingMessage, res: ServerResponse) {
  const dist = path.join(raizProjeto(), 'dist');
  const url = new URL(req.url || '/', 'http://localhost');
  let relativo = decodeURIComponent(url.pathname);
  if (relativo === '/') relativo = '/index.html';
  const alvo = path.normalize(path.join(dist, relativo));
  if (!alvo.startsWith(dist)) {
    res.writeHead(403).end();
    return;
  }
  const ficheiro = existsSync(alvo) && statSync(alvo).isFile() ? alvo : path.join(dist, 'index.html');
  if (!existsSync(ficheiro)) {
    res.writeHead(404).end();
    return;
  }
  res.writeHead(200, { 'Content-Type': TIPOS[path.extname(ficheiro)] || 'application/octet-stream' });
  createReadStream(ficheiro).pipe(res);
}

const servidor = createServer(async (req, res) => {
  const url = new URL(req.url || '/', 'http://localhost');
  try {
    if (req.method === 'GET' && url.pathname === '/api/memoria') {
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
      res.end(JSON.stringify({ epoch: lerEpoch() }));
      return;
    }
    if (await tratarAdmin(req, res, url, admin, lerCorpo)) return;
    if (req.method === 'POST' && url.pathname === '/api/chat') {
      const corpo = JSON.parse(await lerCorpo(req, 80_000)) as {
        mensagens?: { role: string; content: string }[];
        idioma?: string;
        instrumento?: string;
      };
      res.writeHead(200, {
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-cache',
        Connection: 'keep-alive',
      });
      if (!cfg.chave) {
        enviar(res, 'erro', { codigo: 'sem_chave' });
        enviar(res, 'fim', {});
        res.end();
        console.log('chat sem_chave');
        return;
      }
      const limite = permitir();
      if (limite !== 'ok') {
        enviar(res, 'erro', { codigo: limite });
        enviar(res, 'fim', {});
        res.end();
        console.log(`chat ${limite}`);
        return;
      }
      if (!repertorio) {
        enviar(res, 'erro', { codigo: 'rede' });
        enviar(res, 'fim', {});
        res.end();
        return;
      }
      const idioma = corpo.idioma === 'en' ? 'en' : 'pt-PT';
      const instrumento = corpo.instrumento === 'guitarra' ? 'guitarra' : 'teclado';
      const mensagens = Array.isArray(corpo.mensagens)
        ? corpo.mensagens
            .filter((m) => (m.role === 'user' || m.role === 'assistant') && typeof m.content === 'string')
            .slice(-20)
            .map((m) => ({ role: m.role, content: m.content.slice(0, 4000) }))
        : [];
      const sinal = new AbortController();
      const tempo = setTimeout(() => sinal.abort(), 90_000);
      res.on('close', () => {
        if (!res.writableEnded) sinal.abort();
      });
      try {
        await conversar({
          chave: cfg.chave,
          modelo: cfg.modelo,
          maxTokens: cfg.maxTokens,
          repertorio,
          idioma,
          instrumento,
          mensagens,
          sinal: sinal.signal,
          aoTexto: (t) => enviar(res, 'texto', { t }),
          aoTocar: (pacote) => enviar(res, 'play', { pacote }),
        });
        enviar(res, 'fim', {});
        console.log('chat ok');
      } catch (erro) {
        const codigo = sinal.signal.aborted ? 'tempo' : (erro as { codigo?: string }).codigo || 'rede';
        if (!res.writableEnded) enviar(res, 'erro', { codigo });
        console.log(`chat ${codigo}`);
      } finally {
        clearTimeout(tempo);
        if (!res.writableEnded) res.end();
      }
      return;
    }
    if (req.method === 'POST' && url.pathname === '/api/voz') {
      if (!cfg.chave) {
        res.writeHead(503, { 'Content-Type': 'application/json' }).end(JSON.stringify({ codigo: 'sem_chave' }));
        console.log('voz sem_chave');
        return;
      }
      const corpo = JSON.parse(await lerCorpo(req, 20_000)) as { texto?: string; idioma?: string };
      const idioma = corpo.idioma === 'en' ? 'en' : 'pt-PT';
      const sinal = new AbortController();
      const tempo = setTimeout(() => sinal.abort(), 30_000);
      try {
        const resultado = await sintetizar(String(corpo.texto || ''), idioma, cfg.voz, cfg.chave, sinal.signal);
        if (!resultado.ok) {
          if (resultado.codigo === 'vazio') res.writeHead(204).end();
          else res.writeHead(502).end();
          console.log(`voz ${resultado.codigo} caracteres=${resultado.caracteres}`);
          return;
        }
        res.writeHead(200, { 'Content-Type': 'audio/mpeg' });
        res.end(resultado.bytes);
        console.log(`voz ok caracteres=${resultado.caracteres}`);
      } catch {
        if (!res.writableEnded) res.writeHead(502).end();
        console.log('voz falhou rede');
      } finally {
        clearTimeout(tempo);
      }
      return;
    }
    if (!modoApi && (req.method === 'GET' || req.method === 'HEAD')) {
      servirEstatico(req, res);
      return;
    }
    res.writeHead(404).end();
  } catch (erro) {
    const codigo = (erro as { codigo?: string }).codigo;
    if (codigo === 'pedido_grande') {
      res.writeHead(413, { 'Content-Type': 'application/json' }).end(JSON.stringify({ codigo }));
      console.log('pedido_grande');
      return;
    }
    if (!res.headersSent) res.writeHead(400).end();
    console.log('pedido invalido');
  }
});

servidor.listen(porta, anfitriao, () => {
  const mostrado = anfitriao === '0.0.0.0' ? '0.0.0.0' : '127.0.0.1';
  console.log(`Maestro a ouvir em http://${mostrado}:${porta}`);
  console.log(cfg.chave ? 'XAI_API_KEY: definida' : 'XAI_API_KEY: não definida');
  if (!cfg.chave) console.log('Abre o ficheiro .env e cola a chave depois de XAI_API_KEY=.');
  if (repertorio) {
    console.log(`Repertório: ${repertorio.caracteresTotais} caracteres sob demanda (estimativa ${Math.round(repertorio.caracteresTotais / 4)} tokens). Índice no prompt: ${repertorio.indiceTexto.length} caracteres.`);
    console.log(`Admin (só neste computador): http://127.0.0.1:${modoApi ? 5173 : porta}/admin`);
  }
  console.log(`Modelo: ${cfg.modelo}. Voz: ${cfg.voz}.`);
});

