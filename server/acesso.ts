import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import { existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';

export type Perfil = 'admin' | 'teste';

interface HashSenha {
  sal: string;
  hash: string;
}

export interface FicheiroSenhas {
  admin: HashSenha | null;
  teste: HashSenha | null;
  remoto: boolean;
}

const VAZIO: FicheiroSenhas = { admin: null, teste: null, remoto: false };
const DUMMY = hashDe('maestro-comparacao-constante');

export function hashDe(palavra: string, sal = randomBytes(16).toString('hex')): HashSenha {
  const hash = scryptSync(palavra, sal, 32, { N: 16384, r: 8, p: 1 }).toString('hex');
  return { sal, hash };
}

function igual(a: HashSenha, palavra: string): boolean {
  const candidato = scryptSync(palavra, a.sal, 32, { N: 16384, r: 8, p: 1 });
  const guardado = Buffer.from(a.hash, 'hex');
  if (guardado.length !== candidato.length) return false;
  return timingSafeEqual(guardado, candidato);
}

export function lerSenhas(caminho: string): FicheiroSenhas {
  if (!existsSync(caminho)) return { ...VAZIO };
  try {
    const o = JSON.parse(readFileSync(caminho, 'utf8')) as Partial<FicheiroSenhas>;
    const hash = (v: unknown): HashSenha | null => {
      if (!v || typeof v !== 'object') return null;
      const h = v as HashSenha;
      if (typeof h.sal !== 'string' || typeof h.hash !== 'string' || !h.sal || !h.hash) return null;
      return { sal: h.sal, hash: h.hash };
    };
    return { admin: hash(o.admin), teste: hash(o.teste), remoto: o.remoto === true };
  } catch {
    return { ...VAZIO };
  }
}

export function gravarSenhas(caminho: string, dados: FicheiroSenhas): void {
  const tmp = caminho + '.tmp';
  writeFileSync(tmp, JSON.stringify({ admin: dados.admin, teste: dados.teste, remoto: dados.remoto }, null, 2) + '\n', { mode: 0o600 });
  renameSync(tmp, caminho);
}

/** Compara sempre as duas palavras-passe, para o tempo não revelar qual existe. */
export function perfilDaPalavra(dados: FicheiroSenhas, palavra: string): Perfil | null {
  const adminOk = igual(dados.admin ?? DUMMY, palavra) && !!dados.admin;
  const testeOk = igual(dados.teste ?? DUMMY, palavra) && !!dados.teste;
  if (adminOk) return 'admin';
  if (testeOk) return 'teste';
  return null;
}

export interface Sessao {
  token: string;
  perfil: Perfil;
  expira: number;
  reposicaoVista: string;
}

export function criarSessoes(agora: () => number, inatividadeMs = 8 * 60 * 60 * 1000) {
  const mapa = new Map<string, Sessao>();
  return {
    abrir(perfil: Perfil, reposicaoVista = ''): Sessao {
      const token = randomBytes(32).toString('hex');
      const sessao: Sessao = { token, perfil, expira: agora() + inatividadeMs, reposicaoVista };
      mapa.set(token, sessao);
      return sessao;
    },
    ler(token: string | null): Sessao | null {
      if (!token) return null;
      const s = mapa.get(token);
      if (!s) return null;
      if (s.expira <= agora()) {
        mapa.delete(token);
        return null;
      }
      s.expira = agora() + inatividadeMs;
      return s;
    },
    fechar(token: string | null) {
      if (token) mapa.delete(token);
    },
    fecharPerfil(perfil: Perfil) {
      for (const [token, s] of mapa) if (s.perfil === perfil) mapa.delete(token);
    },
  };
}

export interface Tentativa {
  falhas: number;
  ate: number;
}

export function criarTentativas(agora: () => number) {
  const mapa = new Map<string, Tentativa>();
  return {
    ver(chave: string): { bloqueado: boolean; segundos: number } {
      const t = mapa.get(chave);
      if (!t || t.falhas < 5 || t.ate <= agora()) return { bloqueado: false, segundos: 0 };
      return { bloqueado: true, segundos: Math.max(1, Math.ceil((t.ate - agora()) / 1000)) };
    },
    falhar(chave: string): number {
      const t = mapa.get(chave) ?? { falhas: 0, ate: 0 };
      if (t.ate > agora()) return Math.max(1, Math.ceil((t.ate - agora()) / 1000));
      t.falhas += 1;
      if (t.falhas >= 5) {
        const expo = Math.min(t.falhas - 5, 4);
        t.ate = agora() + Math.min(15 * 60_000, 60_000 * 2 ** expo);
      }
      mapa.set(chave, t);
      return t.falhas >= 5 ? Math.max(1, Math.ceil((t.ate - agora()) / 1000)) : 0;
    },
    zerar(chave: string) {
      mapa.delete(chave);
    },
  };
}

export function lerCookie(req: IncomingMessage, nome: string): string | null {
  const bruto = req.headers.cookie;
  if (!bruto) return null;
  for (const parte of bruto.split(';')) {
    const i = parte.indexOf('=');
    if (i < 1) continue;
    if (parte.slice(0, i).trim() === nome) return decodeURIComponent(parte.slice(i + 1).trim());
  }
  return null;
}

export function cookieSessao(token: string, seguro: boolean, maxAge: number): string {
  const partes = [`maestro_admin=${encodeURIComponent(token)}`, 'HttpOnly', 'SameSite=Strict', 'Path=/', 'Max-Age=' + maxAge];
  if (seguro) partes.push('Secure');
  return partes.join('; ');
}

export function pedidoSeguro(req: IncomingMessage): boolean {
  return Boolean(req.socket && (req.socket as { encrypted?: boolean }).encrypted) || req.headers['x-forwarded-proto'] === 'https';
}

/** Em dev:lan o Vite fala com a API a partir de 127.0.0.1. Só nesse caso se usa o IP que o proxy encaminha, para o bloqueio de um aparelho não apanhar os outros. Um cliente remoto não pode escolher esta chave. */
export function chaveCliente(req: IncomingMessage): string {
  const direto = req.socket.remoteAddress ?? '';
  const local = direto === '127.0.0.1' || direto === '::1' || direto === '::ffff:127.0.0.1';
  const fwd = req.headers['x-forwarded-for'];
  if (local && typeof fwd === 'string' && fwd.trim()) return 'via:' + fwd.split(',')[0].trim();
  return direto || 'desconhecido';
}

export function origemObrigatoria(req: IncomingMessage): boolean {
  const origem = req.headers.origin;
  if (!origem || typeof origem !== 'string') return false;
  try {
    return new URL(origem).host === req.headers.host;
  } catch {
    return false;
  }
}

export function localPedido(req: IncomingMessage): boolean {
  const a = req.socket.remoteAddress ?? '';
  return a === '127.0.0.1' || a === '::1' || a === '::ffff:127.0.0.1';
}

export function cabecalhosJson(extra: Record<string, string> = {}): Record<string, string> {
  return { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', ...extra };
}

export function responderJson(res: ServerResponse, estado: number, corpo: unknown, extra: Record<string, string> = {}) {
  res.writeHead(estado, cabecalhosJson(extra));
  res.end(JSON.stringify(corpo));
}
