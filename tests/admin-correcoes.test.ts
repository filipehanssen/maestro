import { readFileSync } from 'node:fs';
import type { IncomingMessage } from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { chaveCliente } from '../server/acesso.js';
import { contextoPadrao, validarContexto } from '../server/contexto-editavel.js';
import type { Repertorio } from '../server/repertorio.js';
import { criarLivro } from '../server/versoes.js';

const html = readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), '../server/admin-pagina.html'), 'utf8');

function chaves(): { 'pt-PT': Record<string, string>; en: Record<string, string> } {
  const start = html.indexOf('const CHAVES = ');
  const end = html.indexOf(';\nlet idioma');
  return eval('(' + html.slice(start + 'const CHAVES = '.length, end) + ')');
}

function luminancia(hex: string): number {
  const n = parseInt(hex.slice(1), 16);
  const canal = (c: number) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  const r = canal((n >> 16) & 255);
  const g = canal((n >> 8) & 255);
  const b = canal(n & 255);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contraste(a: string, fundo: string): number {
  const x = luminancia(a);
  const y = luminancia(fundo);
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}

describe('correções do admin', () => {
  it('as chaves de PT-PT e EN coincidem e o fallback não mostra a chave', () => {
    const d = chaves();
    expect(Object.keys(d['pt-PT']).sort()).toEqual(Object.keys(d.en).sort());
    expect(d.en['login.ajuda']).toBeTruthy();
    expect(d.en['rep.titulo']).toBe('Repertoire');
    expect(d.en['ctx.auto_desc']).toMatch(/repertoire/i);
    expect(html).toContain("const pt = CHAVES['pt-PT']");
    expect(html).toContain('console.warn');
    expect(html).not.toContain('|| chave;');
  });

  it('o rascunho não depende do ecrã e a barra de guardar aparece com alterações', () => {
    expect(html).toContain("return 'maestro-admin-rascunho:' + (estado.perfil || '');");
    expect(html).not.toContain("+ ':' + rota()");
    expect(html).toContain('localStorage.setItem(chaveRascunho()');
    expect(html).toContain('versaoBase: estado.versaoBase');
    expect(html).toContain('function ir(para)');
    expect(html).not.toContain('simular erro ao guardar');
    expect(html).not.toMatch(/somente leitura|cadeado|\bpiano\b/i);
    const ir = html.slice(html.indexOf('function ir(para)'), html.indexOf("document.body.addEventListener('click'"));
    expect(ir).not.toContain('guardar.descartar');
  });

  it('a regra vazia devolve código e posição', () => {
    const base = contextoPadrao();
    const falha = validarContexto({ quem: base.quem, regras: [{ id: 'r1', texto: 'Uma regra.' }, { id: 'r2', texto: '   ' }] });
    expect(falha.ok).toBe(false);
    if (!falha.ok) {
      expect(falha.codigo).toBe('regra_vazia');
      expect(falha.indice).toBe(1);
      expect(falha.campo).toBe('regra');
    }
  });

  it('a restauração guarda o id de origem e não uma data ISO', () => {
    const livro = criarLivro({ caminho: null, agora: () => Date.parse('2026-12-11T13:00:00.000Z'), pedirResumo: async () => null });
    const estado = { desativados: { topicos: [], tonalidades: [] }, extras: [], copias: [], contexto: contextoPadrao() };
    const rep = { estado, base: [] } as unknown as Repertorio;
    livro.garantirInicial(rep, 'admin');
    const seguinte = structuredClone(estado);
    seguinte.contexto = { ...contextoPadrao(), quem: 'Quem da versão seguinte para o nome.' };
    livro.registar(rep, { ...rep, estado: seguinte }, 'admin', null);
    const antiga = livro.listar(0, 20).versoes.find((v) => v.saiuEm);
    expect(antiga).toBeTruthy();
    const restaurada = livro.restaurarDe(antiga!.id, 'admin', rep);
    expect(restaurada.ok).toBe(true);
    if (restaurada.ok) {
      expect(restaurada.versao.origemId).toBe(antiga!.id);
      expect(restaurada.versao.nome).toBeNull();
      expect(JSON.stringify(restaurada.versao)).not.toMatch(/Restaurada de «\d{4}-/);
    }
    expect(html).toContain('vrs.restaurada_de');
  });

  it('o diálogo de conflito explica e a sessão expirada tem Cancelar e formulário', () => {
    expect(html).toContain('conflito.texto');
    expect(html).toContain('conflito.guardado');
    expect(html).toContain('conflito.rascunho');
    expect(html).toContain("id: 'ver', rotulo: t('conflito.ver'), primario: true");
    expect(html).toContain('id="dlg-form"');
    expect(html).toContain("id: 'cancelar', rotulo: t('comum.cancelar')");
    expect(html).toContain("reject({ codigo: 'cancelado' })");
    expect(html).toContain("return api(metodo, caminho, corpo, 'retry')");
  });

  it('as bordas dos campos contrastam e os rótulos estão ligados', () => {
    expect(contraste('#8A8577', '#FFFFFF')).toBeGreaterThanOrEqual(3);
    expect(contraste('#14172B', '#F6F5F0')).toBeGreaterThanOrEqual(4.5);
    expect(contraste('#FFFFFF', '#2845BA')).toBeGreaterThanOrEqual(4.5);
    expect(contraste('#C9CEE6', '#0E1126')).toBeGreaterThanOrEqual(4.5);
    expect(contraste('#5B64A6', '#080916')).toBeGreaterThanOrEqual(3);
    expect(html).toContain('border: 1px solid #5B64A6');
    expect(html).toContain('for="nome-consolidar"');
    expect(html).toContain('min-height: 44px');
  });

  it('o bloqueio distingue clientes atrás do proxy local', () => {
    const a = { socket: { remoteAddress: '127.0.0.1' }, headers: { 'x-forwarded-for': '192.168.1.20' } } as IncomingMessage;
    const b = { socket: { remoteAddress: '127.0.0.1' }, headers: { 'x-forwarded-for': '192.168.1.21' } } as IncomingMessage;
    const remoto = { socket: { remoteAddress: '10.0.0.8' }, headers: { 'x-forwarded-for': '1.2.3.4' } } as IncomingMessage;
    expect(chaveCliente(a)).toBe('via:192.168.1.20');
    expect(chaveCliente(b)).not.toBe(chaveCliente(a));
    expect(chaveCliente(remoto)).toBe('10.0.0.8');
  });
});
