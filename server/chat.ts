import { traduzir } from '../src/tradutor/index.js';
import type { Pacote } from '../src/tradutor/tipos.js';
import { esquemaTocar, montarPrompt } from './prompt.js';
import { consultarRepertorio, esquemaConsultarRepertorio, ferramentasAtivas, limiteMemoria, type Repertorio } from './repertorio.js';

interface Mensagem { role: string; content: string }
interface Opcoes {
  chave: string;
  modelo: string;
  maxTokens: number;
  repertorio: Repertorio;
  idioma: 'pt-PT' | 'en';
  instrumento: string;
  mensagens: Mensagem[];
  sinal: AbortSignal;
  aoTexto: (delta: string) => void;
  aoTocar: (pacote: Pacote) => void;
}

export async function conversar(op: Opcoes) {
  const limite = limiteMemoria(op.repertorio);
  const mensagens: unknown[] = [
    { role: 'system', content: montarPrompt(op.repertorio, op.idioma, op.instrumento) },
    ...(limite === 0 ? [] : op.mensagens.slice(-limite)),
  ];
  let falhas = 0;
  for (let volta = 0; volta < 8; volta++) {
    if (op.sinal.aborted) return;
    const semFerramentas = falhas >= 3;
    const resultado = await completar(op, mensagens, !semFerramentas);
    registarUso(resultado.uso);
    if (!resultado.chamadas.length || semFerramentas) return;
    mensagens.push({
      role: 'assistant',
      content: resultado.texto || null,
      tool_calls: resultado.chamadas.map((c) => ({
        id: c.id,
        type: 'function',
        function: { name: c.nome, arguments: c.argumentos },
      })),
    });
    for (const chamada of resultado.chamadas) {
      if (chamada.nome === 'consultar_repertorio') {
        // Consulta ao repertório: não conta como falha de tradução do tocar.
        let pedido: { topico?: string; tonalidade?: string } = {};
        try {
          const lido: unknown = JSON.parse(chamada.argumentos || '{}');
          if (lido && typeof lido === 'object') pedido = lido as { topico?: string; tonalidade?: string };
        } catch {
          pedido = {};
        }
        const consulta = consultarRepertorio(op.repertorio, pedido);
        console.log('repertorio ' + (consulta.ok ? 'ok' : 'erro') + ' tokens~' + consulta.tokensEstimados);
        mensagens.push({ role: 'tool', tool_call_id: chamada.id, content: JSON.stringify(consulta) });
        continue;
      }
      if (chamada.nome !== 'tocar') {
        mensagens.push({ role: 'tool', tool_call_id: chamada.id, content: JSON.stringify({ ok: false, erros: [{ codigo: 'INSTRUMENTO_DESCONHECIDO', mensagem: 'Ferramenta desconhecida.' }] }) });
        continue;
      }
      let args: unknown = chamada.argumentos;
      try {
        args = JSON.parse(chamada.argumentos);
      } catch {
        args = chamada.argumentos;
      }
      const traducao = traduzir(args);
      if (!traducao.ok) {
        falhas += 1;
        mensagens.push({
          role: 'tool',
          tool_call_id: chamada.id,
          content: JSON.stringify({
            ok: false,
            erros: traducao.erros,
            ...(falhas >= 3
              ? { aviso: 'Limite de correções atingido. Não chames a ferramenta outra vez. Explica ao aluno, no idioma selecionado, porque não tocas.' }
              : {}),
          }),
        });
      } else {
        falhas = 0;
        op.aoTocar(traducao.pacote);
        mensagens.push({
          role: 'tool',
          tool_call_id: chamada.id,
          content: JSON.stringify({ ok: true, resumo: traducao.resumo, posicoes: traducao.posicoes, avisos: traducao.avisos }),
        });
      }
    }
  }
}

function registarUso(uso: { prompt_tokens?: number; completion_tokens?: number; prompt_tokens_details?: { cached_tokens?: number } } | null) {
  if (!uso) return;
  const entrada = Number(uso.prompt_tokens) || 0;
  const saida = Number(uso.completion_tokens) || 0;
  const cache = Number(uso.prompt_tokens_details?.cached_tokens) || 0;
  console.log(`tokens entrada=${entrada} cache=${cache} saida=${saida}`);
}

async function completar(op: Opcoes, mensagens: unknown[], comFerramentas: boolean) {
  const corpo: Record<string, unknown> = {
    model: op.modelo,
    stream: true,
    stream_options: { include_usage: true },
    max_tokens: op.maxTokens,
    parallel_tool_calls: false,
    messages: mensagens,
  };
  if (comFerramentas) {
    const ativas = ferramentasAtivas(op.repertorio);
    const tools = [];
    if (ativas.tocar) tools.push(esquemaTocar(op.repertorio));
    if (ativas.consultar) tools.push(esquemaConsultarRepertorio(op.repertorio));
    if (tools.length) corpo.tools = tools;
  }
  const res = await fetch('https://api.x.ai/v1/chat/completions', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${op.chave}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(corpo),
    signal: op.sinal,
  });
  if (!res.ok) {
    const codigo = res.status === 401 ? 'chave' : res.status === 429 ? 'limite' : 'rede';
    throw Object.assign(new Error('api'), { codigo });
  }
  if (!res.body) throw Object.assign(new Error('api'), { codigo: 'rede' });
  const leitor = res.body.getReader();
  const dec = new TextDecoder();
  let buf = '';
  let texto = '';
  type Uso = { prompt_tokens?: number; completion_tokens?: number; prompt_tokens_details?: { cached_tokens?: number } };
  let uso: Uso | null = null;
  const chamadas: { id: string; nome: string; argumentos: string }[] = [];
  while (true) {
    const { done, value } = await leitor.read();
    if (done) break;
    buf += dec.decode(value, { stream: true });
    const linhas = buf.split('\n');
    buf = linhas.pop() ?? '';
    for (const linha of linhas) {
      const t = linha.trim();
      if (!t.startsWith('data:')) continue;
      const dados = t.slice(5).trim();
      if (!dados || dados === '[DONE]') continue;
      let json: { choices?: { delta?: { content?: string; tool_calls?: { index?: number; id?: string; function?: { name?: string; arguments?: string } }[] } }[]; usage?: Uso };
      try {
        json = JSON.parse(dados);
      } catch {
        continue;
      }
      if (json.usage) uso = json.usage;
      const delta = json.choices?.[0]?.delta;
      if (!delta) continue;
      if (typeof delta.content === 'string' && delta.content) {
        texto += delta.content;
        op.aoTexto(delta.content);
      }
      for (const tc of delta.tool_calls ?? []) {
        const i = tc.index ?? 0;
        if (!chamadas[i]) chamadas[i] = { id: '', nome: '', argumentos: '' };
        if (tc.id) chamadas[i].id = tc.id;
        if (tc.function?.name) chamadas[i].nome += tc.function.name;
        if (tc.function?.arguments) chamadas[i].argumentos += tc.function.arguments;
      }
    }
  }
  return { texto, chamadas: chamadas.filter(Boolean), uso };
}

