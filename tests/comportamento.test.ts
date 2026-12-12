import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { deflateRawSync } from 'node:zlib';
import { afterEach, describe, expect, it } from 'vitest';
import { IDENTIDADE_PADRAO } from '../server/contexto-editavel.js';
import { bytesParaTexto, docxParaTexto, htmlParaTexto, interpretarDestilado, pdfParaTexto } from '../server/extrair-material.js';
import { lerEpoch, zerarMemoria } from '../server/memoria-conversa.js';
import { blocosPrompt } from '../server/prompt.js';
import { painelFabrica, type Repertorio } from '../server/repertorio.js';

function zip(nome: string, conteudo: Buffer, metodo: number, dados: Buffer): Buffer {
  const nomeB = Buffer.from(nome);
  const cab = Buffer.alloc(30);
  cab.writeUInt32LE(0x04034b50, 0);
  cab.writeUInt16LE(metodo, 8);
  cab.writeUInt32LE(dados.length, 18);
  cab.writeUInt32LE(conteudo.length, 22);
  cab.writeUInt16LE(nomeB.length, 26);
  return Buffer.concat([cab, nomeB, dados]);
}

describe('comportamento e estudo', () => {
  const pastas: string[] = [];
  afterEach(() => {
    for (const p of pastas) rmSync(p, { recursive: true, force: true });
    pastas.length = 0;
  });

  it('o texto gravado substitui a identidade e ignora o comportamento antigo', () => {
    const painel = painelFabrica();
    painel.comportamento = 'Responde só com uma frase curta.';
    painel.jeito = 'Este jeito antigo não pode entrar.';
    const rep = { estado: { painel }, indiceTexto: 'idx' } as Repertorio;
    const id = blocosPrompt(rep, 'pt-PT', 'teclado').identidade;
    expect(id.startsWith('Responde só com uma frase curta.')).toBe(true);
    expect(id).not.toContain('Este jeito antigo');
    expect(id).not.toContain('És o Maestro');
  });

  it('sem texto gravado mantém a identidade de fábrica', () => {
    const rep = { estado: { painel: painelFabrica() }, indiceTexto: 'idx' } as Repertorio;
    expect(blocosPrompt(rep, 'pt-PT', 'teclado').identidade).toContain(IDENTIDADE_PADRAO);
  });

  it('caixa vazia gravada volta à identidade de fábrica', () => {
    const painel = painelFabrica();
    painel.comportamento = '   ';
    const rep = { estado: { painel }, indiceTexto: 'idx' } as Repertorio;
    expect(blocosPrompt(rep, 'pt-PT', 'teclado').identidade.startsWith(IDENTIDADE_PADRAO)).toBe(true);
  });

  it('lê pdf, docx e html e interpreta o JSON do estudo', () => {
    const pdf = Buffer.from('%PDF-1.1\n1 0 obj<</Length 40>>stream\nBT (Escala maior) Tj ET\nendstream\nendobj\n');
    expect(pdfParaTexto(pdf)).toContain('Escala maior');
    const xml = Buffer.from('<w:document><w:p><w:t>Campo harmónico</w:t></w:p></w:document>');
    const docx = zip('word/document.xml', xml, 8, deflateRawSync(xml));
    expect(docxParaTexto(docx)).toContain('Campo harmónico');
    expect(htmlParaTexto('<p>Dó maior</p><script>segredo</script>')).toBe('Dó maior');
    expect(bytesParaTexto('nota.txt', 'text/plain', Buffer.from('Ré menor'))).toBe('Ré menor');
    expect(interpretarDestilado('```json\n{"titulo":"Dó maior","conteudo":"Escala de Dó."}\n```')).toEqual({
      titulo: 'Dó maior',
      conteudo: 'Escala de Dó.',
    });
  });

  it('zerar a memória só muda o epoch e não apaga versões', () => {
    const pasta = mkdtempSync(path.join(tmpdir(), 'maestro-mem-'));
    pastas.push(pasta);
    const versoes = path.join(pasta, 'admin-versoes.json');
    expect(lerEpoch(pasta)).toBe(1);
    expect(zerarMemoria(pasta)).toBe(2);
    expect(lerEpoch(pasta)).toBe(2);
    expect(readFileSync(path.join(pasta, 'admin-memoria.json'), 'utf8')).toContain('"epoch":2');
    expect(() => readFileSync(versoes, 'utf8')).toThrow();
  });
});
