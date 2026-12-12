import { existsSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export function raizProjeto(): string {
  const aqui = path.dirname(fileURLToPath(import.meta.url));
  const candidatos = [path.resolve(aqui, '..'), path.resolve(aqui, '../..'), process.cwd()];
  for (const candidato of candidatos) {
    if (existsSync(path.join(candidato, 'package.json'))) return candidato;
  }
  return process.cwd();
}

export function carregarEnv() {
  const ficheiro = path.join(raizProjeto(), '.env');
  if (!existsSync(ficheiro)) return;
  const texto = readFileSync(ficheiro, 'utf8');
  for (const linha of texto.split('\n')) {
    const limpa = linha.trim();
    if (!limpa || limpa.startsWith('#')) continue;
    const i = limpa.indexOf('=');
    if (i < 1) continue;
    const chave = limpa.slice(0, i).trim();
    let valor = limpa.slice(i + 1).trim();
    if ((valor.startsWith('"') && valor.endsWith('"')) || (valor.startsWith("'") && valor.endsWith("'"))) {
      valor = valor.slice(1, -1);
    }
    if (process.env[chave] === undefined) process.env[chave] = valor;
  }
}

export function configuracao() {
  carregarEnv();
  const numero = (nome: string, omissao: number) => {
    const bruto = process.env[nome];
    const n = bruto ? Number(bruto) : omissao;
    return Number.isFinite(n) && n > 0 ? n : omissao;
  };
  return {
    chave: process.env.XAI_API_KEY?.trim() || '',
    modelo: process.env.XAI_MODEL?.trim() || 'grok-4.7',
    voz: process.env.XAI_VOICE?.trim() || 'ara',
    porta: numero('PORT', 3000),
    maxTokens: numero('MAX_TOKENS', 1200),
    limiteMinuto: numero('LIMITE_POR_MINUTO', 20),
    limiteDia: numero('LIMITE_POR_DIA', 300),
  };
}
