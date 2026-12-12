import type { IncomingMessage, ServerResponse } from 'node:http';
import { tratarPedido, type ServicoAdmin } from './admin-servico.js';
import { esquemaTocar, blocosPrompt, descricaoTocarPadrao, regrasTocarPadrao } from './prompt.js';
import { consultarRepertorio, descricaoConsultarPadrao, esquemaConsultarRepertorio, estimarTokens, itensRepertorio, type Repertorio, type ResultadoConsulta } from './repertorio.js';

export type Idioma = 'pt-PT' | 'en';
export type Instrumento = 'teclado' | 'guitarra';

export interface PedidoContexto {
  idioma?: unknown;
  instrumento?: unknown;
  topico?: unknown;
  tonalidade?: unknown;
}

export function normalizarIdioma(v: unknown): Idioma {
  return v === 'en' ? 'en' : 'pt-PT';
}

export function normalizarInstrumento(v: unknown): Instrumento {
  return v === 'guitarra' ? 'guitarra' : 'teclado';
}

export function listaRepertorio(rep: Repertorio) {
  return itensRepertorio(rep).map((i) => ({
    tipo: i.tipo,
    id: i.id,
    titulo: i.titulo,
    origem: i.origem,
    ativo: i.ativo,
    caracteres: i.conteudo.length,
    tokensEstimados: estimarTokens(i.conteudo.length),
  }));
}

/** Dados da página /admin. Só texto do prompt e do repertório: nunca variáveis de ambiente nem chaves. */
export function dadosContexto(rep: Repertorio, pedido: PedidoContexto = {}) {
  const idioma = normalizarIdioma(pedido.idioma);
  const instrumento = normalizarInstrumento(pedido.instrumento);
  const blocos = blocosPrompt(rep, idioma, instrumento);
  const caracteresPrompt = blocos.completo.length;
  const tokensPrompt = estimarTokens(caracteresPrompt);
  const caracteresAntes = caracteresPrompt + rep.caracteresTotais;
  const tokensAntes = estimarTokens(caracteresAntes);
  const tam = (s: string) => ({ caracteres: s.length, tokensEstimados: estimarTokens(s.length) });
  let consulta: ResultadoConsulta | null = null;
  const topico = typeof pedido.topico === 'string' ? pedido.topico : '';
  const tonalidade = typeof pedido.tonalidade === 'string' ? pedido.tonalidade : '';
  if (topico || tonalidade) consulta = consultarRepertorio(rep, { topico, tonalidade });
  return {
    idioma,
    instrumento,
    blocos,
    tamanhos: {
      identidade: tam(blocos.identidade),
      regrasTocar: tam(blocos.regrasTocar),
      indiceRepertorio: tam(blocos.indiceRepertorio),
      contextoSessao: tam(blocos.contextoSessao),
      completo: tam(blocos.completo),
    },
    estatisticas: {
      caracteresPrompt,
      tokensEstimados: tokensPrompt,
      caracteresOriginais: rep.caracteresTotais,
      tokensOriginais: estimarTokens(rep.caracteresTotais),
      caracteresAntes,
      tokensAntes,
      reducaoPercentual: Math.round((1 - tokensPrompt / tokensAntes) * 1000) / 10,
    },
    repertorio: listaRepertorio(rep),
    consulta,
    tecnico: {
      regrasTocar: blocos.regrasTocar,
      descricaoTocar: esquemaTocar(rep).function.description,
      descricaoConsultar: esquemaConsultarRepertorio(rep).function.description,
      padrao: {
        regrasTocar: regrasTocarPadrao(),
        descricaoTocar: descricaoTocarPadrao(),
        descricaoConsultar: descricaoConsultarPadrao(),
      },
    },
  };
}

/** Trata /admin e /api/admin/*. Devolve true se o pedido era do admin. */
export async function tratarAdmin(
  req: IncomingMessage,
  res: ServerResponse,
  url: URL,
  servico: ServicoAdmin,
  lerCorpo: (req: IncomingMessage, limite: number) => Promise<string>,
): Promise<boolean> {
  return tratarPedido(servico, dadosContexto, req, res, url, lerCorpo);
}

