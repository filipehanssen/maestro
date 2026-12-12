import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { inflateRawSync } from 'node:zlib';

const LIMITE = 24_000;

export function htmlParaTexto(html: string): string {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, LIMITE);
}

export function lerEntradaZip(buf: Buffer, nome: string): Buffer | null {
  let o = 0;
  while (o + 30 < buf.length) {
    if (buf.readUInt32LE(o) !== 0x04034b50) break;
    const metodo = buf.readUInt16LE(o + 8);
    const comp = buf.readUInt32LE(o + 18);
    const nomeLen = buf.readUInt16LE(o + 26);
    const extra = buf.readUInt16LE(o + 28);
    const atual = buf.subarray(o + 30, o + 30 + nomeLen).toString('utf8');
    const inicio = o + 30 + nomeLen + extra;
    if (comp === 0xffffffff || inicio + comp > buf.length) return null;
    const dados = buf.subarray(inicio, inicio + comp);
    if (atual === nome) {
      if (metodo === 0) return Buffer.from(dados);
      if (metodo === 8) {
        try {
          return inflateRawSync(dados);
        } catch {
          return null;
        }
      }
      return null;
    }
    o = inicio + comp;
  }
  return null;
}

export function docxParaTexto(buf: Buffer): string {
  const xml = lerEntradaZip(buf, 'word/document.xml');
  if (!xml) return '';
  return htmlParaTexto(xml.toString('utf8').replace(/<w:p[ >]/g, '\n'));
}

function pdfCadeia(bruta: string): string {
  return bruta
    .replace(/\\n/g, '\n')
    .replace(/\\r/g, '')
    .replace(/\\t/g, ' ')
    .replace(/\\\(/g, '(')
    .replace(/\\\)/g, ')')
    .replace(/\\\\/g, '\\')
    .replace(/\\([0-7]{1,3})/g, (_, oct: string) => String.fromCharCode(parseInt(oct, 8)));
}

export function pdfParaTexto(buf: Buffer): string {
  const cru = buf.toString('latin1');
  const blocos: string[] = [];
  const streams = cru.matchAll(/stream\r?\n([\s\S]*?)endstream/g);
  for (const m of streams) {
    let pedaco = Buffer.from(m[1], 'latin1');
    if (pedaco[0] === 0x0a) pedaco = pedaco.subarray(1);
    let texto = '';
    try {
      texto = inflateRawSync(pedaco).toString('latin1');
    } catch {
      texto = pedaco.toString('latin1');
    }
    blocos.push(texto);
  }
  const fonte = blocos.join('\n') || cru;
  const saida: string[] = [];
  for (const m of fonte.matchAll(/\((?:\\.|[^\\)])*\)\s*Tj/g)) {
    const interno = m[0].slice(1, m[0].lastIndexOf(')'));
    saida.push(pdfCadeia(interno));
  }
  for (const m of fonte.matchAll(/\[(.*?)\]\s*TJ/g)) {
    for (const s of m[1].matchAll(/\((?:\\.|[^\\)])*\)/g)) {
      saida.push(pdfCadeia(s[0].slice(1, -1)));
    }
  }
  return saida.join(' ').replace(/\s+/g, ' ').trim().slice(0, LIMITE);
}

function docParaTexto(buf: Buffer, nome: string): string {
  const pasta = mkdtempSync(path.join(tmpdir(), 'maestro-doc-'));
  const alvo = path.join(pasta, nome.replace(/[^\w.-]+/g, '_') || 'material.doc');
  try {
    writeFileSync(alvo, buf);
    const r = spawnSync('textutil', ['-convert', 'txt', '-stdout', alvo], { encoding: 'utf8', timeout: 20_000 });
    if (r.status !== 0) return '';
    return (r.stdout || '').replace(/\s+/g, ' ').trim().slice(0, LIMITE);
  } catch {
    return '';
  } finally {
    rmSync(pasta, { recursive: true, force: true });
  }
}

export function bytesParaTexto(nome: string, mime: string, buf: Buffer): string {
  const ext = path.extname(nome).toLowerCase();
  const tipo = mime.toLowerCase();
  if (ext === '.docx' || tipo.includes('wordprocessingml')) return docxParaTexto(buf);
  if (ext === '.pdf' || tipo === 'application/pdf') return pdfParaTexto(buf);
  if (ext === '.doc' || tipo === 'application/msword') return docParaTexto(buf, nome);
  if (ext === '.html' || ext === '.htm' || tipo.includes('html')) return htmlParaTexto(buf.toString('utf8'));
  if (tipo.startsWith('audio/') || ['.mp3', '.wav', '.m4a', '.ogg', '.webm', '.flac'].includes(ext)) return '';
  return buf.toString('utf8').replace(/\0/g, '').replace(/\s+/g, ' ').trim().slice(0, LIMITE);
}

export async function ligacaoParaTexto(url: string): Promise<string> {
  let destino: URL;
  try {
    destino = new URL(url);
  } catch {
    return '';
  }
  if (destino.protocol !== 'http:' && destino.protocol !== 'https:') return '';
  const ctrl = new AbortController();
  const tempo = setTimeout(() => ctrl.abort(), 15_000);
  try {
    const res = await fetch(destino, { signal: ctrl.signal, redirect: 'follow' });
    if (!res.ok) return '';
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length > 1_500_000) return '';
    const tipo = res.headers.get('content-type') || '';
    if (tipo.includes('html')) return htmlParaTexto(buf.toString('utf8'));
    return bytesParaTexto(path.basename(destino.pathname) || 'ligacao.txt', tipo, buf);
  } catch {
    return '';
  } finally {
    clearTimeout(tempo);
  }
}

export function interpretarDestilado(bruto: string): { titulo: string; conteudo: string } | null {
  const limpo = bruto.trim().replace(/^```(?:json)?/i, '').replace(/```$/, '').trim();
  const inicio = limpo.indexOf('{');
  const fim = limpo.lastIndexOf('}');
  if (inicio < 0 || fim <= inicio) return null;
  try {
    const o = JSON.parse(limpo.slice(inicio, fim + 1)) as { titulo?: unknown; conteudo?: unknown };
    const titulo = typeof o.titulo === 'string' ? o.titulo.replace(/[\r\n]/g, ' ').trim().slice(0, 120) : '';
    const conteudo = typeof o.conteudo === 'string' ? o.conteudo.replace(/\r\n/g, '\n').trim().slice(0, 12_000) : '';
    if (!titulo || !conteudo) return null;
    return { titulo, conteudo };
  } catch {
    return null;
  }
}

export function eAudio(nome: string, mime: string): boolean {
  const ext = path.extname(nome).toLowerCase();
  return mime.toLowerCase().startsWith('audio/') || ['.mp3', '.wav', '.m4a', '.ogg', '.webm', '.flac'].includes(ext);
}
