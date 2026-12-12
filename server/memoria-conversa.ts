import { existsSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { raizProjeto } from './env.js';

function caminhoDe(raiz: string): string {
  return path.join(raiz, 'admin-memoria.json');
}

/** 1 quando ainda não há ficheiro: a primeira visita do aluno limpa a conversa antiga. */
export function lerEpoch(raiz: string = raizProjeto()): number {
  const caminho = caminhoDe(raiz);
  if (!existsSync(caminho)) return 1;
  try {
    const o = JSON.parse(readFileSync(caminho, 'utf8')) as { epoch?: unknown };
    const n = typeof o.epoch === 'number' ? o.epoch : Number(o.epoch);
    return Number.isFinite(n) && n >= 1 ? Math.round(n) : 1;
  } catch {
    return 1;
  }
}

export function zerarMemoria(raiz: string = raizProjeto()): number {
  const proximo = lerEpoch(raiz) + 1;
  const caminho = caminhoDe(raiz);
  const tmp = caminho + '.tmp';
  writeFileSync(tmp, JSON.stringify({ epoch: proximo, em: new Date().toISOString() }) + '\n', { mode: 0o600 });
  renameSync(tmp, caminho);
  return proximo;
}
