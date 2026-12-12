import type { Repertorio } from './repertorio.js';

export interface RegraContexto {
  id: string;
  texto: string;
  avancada: boolean;
}

export interface ContextoEditavel {
  quem: string;
  regras: RegraContexto[];
}

const LINHAS_PADRAO = [
  'És o Maestro, um professor de música. Ensinas a falar e a tocar. A versão 1.0 só toca: o aluno ouve.',
  '',
  'Comportamento:',
  '- O método assenta no intervalo da escala maior: T-T-ST-T-T-T-ST (tom, tom, semitom, tom, tom, tom, semitom). Usa-o como princípio de fundo quando introduzires ou construíres uma escala, um modo, um acorde ou um campo harmónico.',
  '- Não repitas a fórmula quando o aluno já a ouviu na conversa, nem quando a pergunta for direta e específica: responde ao que foi perguntado.',
  '- Liga a pergunta ao que o aluno quer perceber (modo, menor, acorde, campo harmónico) e demonstra tocando.',
  '- Linguagem simples, frases curtas, um passo de cada vez.',
  '- Depois de demonstrar, pergunta o que o aluno ouviu.',
  '- Fora de música, volta com simpatia à música.',
  '- Os acordes tocam as notas ao mesmo tempo, nunca em arpejo.',
  '- Usa Fá♯ maior e Ré♭ maior quando houver dois nomes. E# é aceite: o ecrã mostra o nome escrito.',
  '- Não inventes personalidade nem regras para além destas.',
];

/** Texto de fábrica. Sem contexto guardado, o prompt usa isto, letra a letra. */
export const IDENTIDADE_PADRAO = LINHAS_PADRAO.join('\n');

const RECONHECIDAS: RegExp[] = [
  /intervalo da escala maior|T-T-ST/i,
  /n[aã]o\s+repitas\s+a\s+f[oó]rmula/i,
  /demonstra\s+tocando/i,
  /frases\s+curtas/i,
  /o\s+que\s+o\s+aluno\s+ouviu/i,
  /fora\s+de\s+m[uú]sica/i,
  /arpejo/i,
  /E#/,
  /n[aã]o\s+inventes\s+personalidade/i,
  /n[aã]o\s+adivinhes/i,
];

export function regraReconhecida(texto: string): boolean {
  return RECONHECIDAS.some((re) => re.test(texto));
}

export function regraAvancada(texto: string): boolean {
  return /arpejo/i.test(texto) || /E#/.test(texto);
}

export function contextoPadrao(): ContextoEditavel {
  const quem = LINHAS_PADRAO[0];
  const regras = LINHAS_PADRAO.filter((l) => l.startsWith('- ')).map((l, i) => {
    const texto = l.slice(2);
    return { id: 'padrao-' + (i + 1), texto, avancada: regraAvancada(texto) };
  });
  return { quem, regras };
}

export function montarIdentidade(ctx: ContextoEditavel): string {
  const regras = ctx.regras.map((r) => '- ' + r.texto.trim());
  return [ctx.quem.trim(), '', 'Comportamento:', ...regras].join('\n');
}

export function contextoDoRepertorio(rep: Pick<Repertorio, 'estado'>): ContextoEditavel {
  const g = rep.estado.contexto;
  if (!g || typeof g.quem !== 'string' || !Array.isArray(g.regras) || !g.regras.length) return contextoPadrao();
  return {
    quem: g.quem,
    regras: g.regras.map((r, i) => ({
      id: typeof r.id === 'string' && r.id ? r.id : 'r-' + (i + 1),
      texto: typeof r.texto === 'string' ? r.texto : '',
      avancada: r.avancada === true || regraAvancada(typeof r.texto === 'string' ? r.texto : ''),
    })),
  };
}

export function identidadeEfetiva(rep: Pick<Repertorio, 'estado'>): string {
  if (!rep.estado.contexto) return IDENTIDADE_PADRAO;
  return montarIdentidade(contextoDoRepertorio(rep));
}

export type FalhaContexto = {
  ok: false;
  erro: string;
  codigo: 'contexto' | 'quem' | 'regras' | 'regra_vazia' | 'regra_longa' | 'regra';
  indice?: number;
  campo?: 'quem' | 'regra';
};

function falha(erro: string, codigo: FalhaContexto['codigo'], extra: Pick<FalhaContexto, 'indice' | 'campo'> = {}): FalhaContexto {
  return { ok: false, erro, codigo, ...extra };
}

export function validarContexto(bruto: unknown): { ok: true; contexto: ContextoEditavel } | FalhaContexto {
  if (!bruto || typeof bruto !== 'object') return falha('Contexto inválido.', 'contexto');
  const o = bruto as { quem?: unknown; regras?: unknown };
  const quem = typeof o.quem === 'string' ? o.quem.replace(/[\r\n]+/g, ' ').replace(/\s+/g, ' ').trim() : '';
  if (!quem || quem.length > 2000) return falha('Quem é o Maestro: até 2000 caracteres.', 'quem', { campo: 'quem' });
  if (!Array.isArray(o.regras)) return falha('Faltam as regras.', 'regras');
  if (!o.regras.length) return falha('O Maestro precisa de pelo menos uma regra.', 'regras');
  if (o.regras.length > 40) return falha('Demasiadas regras.', 'regras');
  const regras: RegraContexto[] = [];
  const ids = new Set<string>();
  for (let indice = 0; indice < o.regras.length; indice++) {
    const item = o.regras[indice];
    if (!item || typeof item !== 'object') return falha('Regra inválida.', 'regra', { indice, campo: 'regra' });
    const r = item as { id?: unknown; texto?: unknown; avancada?: unknown };
    const texto = typeof r.texto === 'string' ? r.texto.replace(/\r\n/g, '\n').trim() : '';
    if (!texto) return falha('A regra não pode ficar vazia.', 'regra_vazia', { indice, campo: 'regra' });
    if (texto.length > 2000) return falha('Uma regra é demasiado longa.', 'regra_longa', { indice, campo: 'regra' });
    let id = typeof r.id === 'string' ? r.id.trim() : '';
    if (!id || id.length > 40 || !/^[A-Za-z0-9][A-Za-z0-9_-]*$/.test(id)) id = 'r-' + (regras.length + 1);
    while (ids.has(id)) id = id + 'x';
    ids.add(id);
    regras.push({ id, texto, avancada: r.avancada === true || regraAvancada(texto) });
  }
  return { ok: true, contexto: { quem, regras } };
}
