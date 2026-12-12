import { idsInstrumentos } from '../src/tradutor/index.js';
import { IDENTIDADE_PADRAO, identidadeEfetiva } from './contexto-editavel.js';
import { painelEfetivo, textoExtraPainel, textoOperacional, type Repertorio } from './repertorio.js';

export function descricaoTocarPadrao(): string {
  return 'Toca uma demonstração no instrumento do aluno (teclado ou guitarra). Usa sempre que o aluno deva OUVIR algo: notas, escalas, modos, acordes, sequências de acordes. Cada evento é uma nota, um grupo de notas simultâneas (acorde) ou uma pausa. Nota = letra A-G maiúscula + alteração opcional (#, b) + oitava 0-8, ex.: C4, F#3, Bb2, E#4. Duração em tempos (tempo 60 = 1 tempo por segundo). Na guitarra, copia corda/casa do material. Se a resposta for ok:false, corrige como indicado e volta a chamar (no máximo 2 vezes).';
}

export function regrasTocarPadrao(): string {
  return [
    'Repertório (ferramenta consultar_repertorio):',
    '- O material didático não está aqui: consulta-o só quando precisares, com os ids do índice abaixo.',
    '- Antes de chamares tocar com notas de uma tonalidade ou modo, consulta essa tonalidade e copia de lá as oitavas e, na guitarra, a corda e a casa. Não adivinhes posições.',
    '- Para detalhes pedagógicos exactos (graus, modos, menores, tríades, campo harmónico), consulta o tópico.',
    '- Conversa simples e perguntas que já sabes responder não precisam de consulta. Pede o mínimo: um tópico e/ou uma tonalidade de cada vez.',
    '',
    'Ferramenta tocar:',
    '- O campo de duração chama-se duracao e está em tempos, não duracao_s. Com tempo 60, 1 tempo = 1 segundo, por isso os números do repertório mantêm-se.',
    '- Não transponhas. Copia a oitava do repertório para o instrumento escolhido (Dó maior é C4 no teclado e C3 na guitarra).',
    '- Na guitarra, nas 12 tonalidades, copia corda e casa exactamente do repertório. Uma nota por corda nos acordes.',
    '- O grau 1 é a nota onde a escala ou o modo tocado começa, não necessariamente o Dó.',
    '- A primeira nota escrita de um acorde é a fundamental.',
    '- Se o tradutor devolver ok:false, corrige como a mensagem indica e volta a chamar, no máximo duas vezes seguidas. Se continuar a falhar, explica ao aluno, no idioma seleccionado, porque não tocas. Nunca digas que tocaste algo que a ferramenta recusou. Nunca transponhas sozinho.',
    '- Se o aluno pedir o outro instrumento, podes tocar nele: o ecrã muda a gaveta.',
    '- Se o aluno pedir mais devagar, baixa o campo tempo (por exemplo 40 a 50). Não há botão de velocidade.',
  ].join('\n');
}

function textoTecnico(rep: Pick<Repertorio, 'estado'>, campo: 'regrasTocar' | 'descricaoTocar' | 'descricaoConsultar'): string | null {
  const v = rep.estado.tecnico?.[campo];
  return typeof v === 'string' && v.trim() ? v.trim() : null;
}

export function esquemaTocar(rep?: Pick<Repertorio, 'estado'>) {
  return {
    type: 'function',
    function: {
      name: 'tocar',
      description: (rep && textoTecnico(rep, 'descricaoTocar')) || descricaoTocarPadrao(),
      parameters: {
        type: 'object',
        required: ['instrumento', 'eventos'],
        properties: {
          instrumento: { type: 'string', enum: idsInstrumentos() },
          titulo: { type: 'string', maxLength: 40 },
          tempo: { type: 'number', minimum: 20, maximum: 240 },
          posicao: { type: 'integer', minimum: 1, maximum: 18 },
          eventos: {
            type: 'array',
            minItems: 1,
            maxItems: 64,
            items: {
              type: 'object',
              properties: {
                nota: { type: 'string' },
                notas: {
                  type: 'array',
                  ...(rep?.estado.painel && painelEfetivo(rep).avancado.maxNotas < 8
                    ? { maxItems: painelEfetivo(rep).avancado.maxNotas }
                    : {}),
                  items: {
                    anyOf: [
                      { type: 'string' },
                      {
                        type: 'object',
                        properties: {
                          nota: { type: 'string' },
                          corda: { type: 'integer' },
                          casa: { type: 'integer' },
                        },
                        required: ['nota'],
                      },
                    ],
                  },
                },
                pausa: { type: 'number' },
                duracao: { type: 'number' },
                rotulo: { type: 'string', maxLength: 24 },
                grau: { type: 'integer', minimum: 1, maximum: 7 },
                corda: { type: 'integer', minimum: 1, maximum: 6 },
                casa: { type: 'integer', minimum: 0, maximum: 22 },
              },
            },
          },
        },
      },
    },
  };
}

export interface BlocosPrompt {
  /** Quem é o Maestro e como ensina. Fixo. */
  identidade: string;
  /** Como consultar o repertório e como usar a ferramenta tocar. Fixo. */
  regrasTocar: string;
  /** Índice curto dos tópicos e tonalidades ativos. Só muda se o repertório mudar. */
  indiceRepertorio: string;
  /** Idioma e instrumento do aluno. Fica no fim para preservar o cache do prefixo. */
  contextoSessao: string;
  completo: string;
}

export function blocosPrompt(repertorio: Repertorio, idioma: 'pt-PT' | 'en', instrumento: string): BlocosPrompt {
  const preferida = repertorio.estado.painel?.avancado.idioma;
  const lingua =
    preferida === 'en' || (preferida !== 'pt-BR' && idioma === 'en')
      ? 'The student selected English. Reply only in English, even if the student writes in another language. Speak note names as C, D, E, F, G, A, B. Say sharp and flat, never symbols or codes like C4.'
      : preferida === 'pt-BR'
        ? 'Responde em português do Brasil. Na fala e no texto, os nomes das notas vão por extenso: Dó, Ré, Mi, Fá, Sol, Lá, Si. Diz sustenido e bemol. Nunca leias códigos como C4 nem símbolos.'
        : 'O aluno selecionou português europeu (PT-PT). Responde só em PT-PT, mesmo que o aluno escreva noutra língua. Escreve harmónica, Jónio, e não a grafia do Brasil. Na fala e no texto, os nomes das notas vão por extenso: Dó, Ré, Mi, Fá, Sol, Lá, Si. Diz sustenido e bemol. Nunca leias códigos como C4 nem símbolos ♯ ♭. Os códigos só entram dentro da ferramenta.';

  const gravado = repertorio.estado.painel?.comportamento;
  const extra = gravado == null ? textoExtraPainel(repertorio) : textoOperacional(repertorio);
  const base = gravado == null ? identidadeEfetiva(repertorio) : gravado.trim() || IDENTIDADE_PADRAO;
  const identidade = base + (extra ? '\n\n' + extra : '');

  const regrasTocar = textoTecnico(repertorio, 'regrasTocar') || regrasTocarPadrao();

  const indiceRepertorio = 'Índice do repertório:\n' + repertorio.indiceTexto;
  const contextoSessao = 'Contexto da sessão:\n' + lingua + '\nO instrumento actual do aluno é: ' + instrumento + '.';
  // A personalidade vem depois das regras fixas de tocar, para prevalecer sobre elas.
  const completo = [regrasTocar, identidade, indiceRepertorio, contextoSessao].join('\n\n');
  return { identidade, regrasTocar, indiceRepertorio, contextoSessao, completo };
}

export function montarPrompt(repertorio: Repertorio, idioma: 'pt-PT' | 'en', instrumento: string): string {
  return blocosPrompt(repertorio, idioma, instrumento).completo;
}

