import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';
import { dadosContexto } from '../server/admin.js';
import { analisarContexto, analisarRepeticao } from '../server/analisador.js';
import { blocosPrompt, montarPrompt } from '../server/prompt.js';
import {
  adicionarExtra,
  carregarRepertorio,
  consultarRepertorio,
  definirAtivo,
  enviarParaLixeira,
  esquemaConsultarRepertorio,
  guardarTecnico,
  removerExtra,
  restaurarDaLixeira,
} from '../server/repertorio.js';
import { midiNaCasa } from '../src/tradutor/guitarra.js';
import { analisarNota } from '../src/tradutor/notas.js';
import { traduzir } from '../src/tradutor/index.js';

const ficheiro = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../02-demonstracoes.md');
const md = readFileSync(ficheiro, 'utf8');

interface NotaG {
  escrita: string;
  corda: number;
  casa: number;
  duracao: number;
}
interface LinhaG {
  tipo: 'sequencia' | 'acorde';
  notas: NotaG[];
}
interface NotaT {
  escrita: string;
}

function ler() {
  const guitarra: LinhaG[] = [];
  const tecladoSeq: NotaT[] = [];
  const tecladoAcordes: NotaT[] = [];
  let zona: 'teclado' | 'guitarra' | null = null;
  for (const bruta of md.split('\n')) {
    const linha = bruta.trim();
    if (/^Teclado:/.test(linha)) {
      zona = 'teclado';
      const resto = linha.replace(/^Teclado:\s*/, '');
      if (resto) tecladoSeq.push(...notasTeclado(resto));
      continue;
    }
    if (/^Guitarra:/.test(linha)) {
      zona = 'guitarra';
      const resto = linha.replace(/^Guitarra:\s*/, '');
      if (resto) guitarra.push({ tipo: 'sequencia', notas: notasGuitarra(resto) });
      continue;
    }
    if (zona === 'guitarra' && linha.includes('[') && linha.includes('(')) {
      guitarra.push({ tipo: 'acorde', notas: notasGuitarra(linha) });
    } else if (zona === 'teclado' && linha.includes('(') && !linha.includes('[')) {
      tecladoAcordes.push(...notasTeclado(linha));
    }
  }
  return { guitarra, tecladoSeq, tecladoAcordes };
}

function notasGuitarra(linha: string): NotaG[] {
  const re = /([A-G](?:##|#|bb|b)?\d)\[(\d+)\/(\d+)\](?::(\d+(?:\.\d+)?))?/g;
  return [...linha.matchAll(re)].map((m) => ({
    escrita: m[1],
    corda: Number(m[2]),
    casa: Number(m[3]),
    duracao: Number(m[4] ?? 3),
  }));
}

function notasTeclado(linha: string): NotaT[] {
  const re = /([A-G](?:##|#|bb|b)?\d)(?!\[)/g;
  return [...linha.matchAll(re)].map((m) => ({ escrita: m[1] }));
}

describe('demonstrações do material', () => {
  const dados = ler();
  const sequencias = dados.guitarra.filter((l) => l.tipo === 'sequencia');
  const acordes = dados.guitarra.filter((l) => l.tipo === 'acorde');

  it('lê 139 sequências, 84 acordes e 1364 notas de guitarra', () => {
    expect(sequencias).toHaveLength(139);
    expect(acordes).toHaveLength(84);
    expect(dados.guitarra).toHaveLength(223);
    const notas = dados.guitarra.reduce((n, l) => n + l.notas.length, 0);
    expect(notas).toBe(1364);
    expect(dados.tecladoSeq).toHaveLength(1112);
  });

  it('aceita as posições forçadas e a altura coincide', () => {
    for (const linha of dados.guitarra) {
      const eventos =
        linha.tipo === 'acorde'
          ? [
              {
                notas: linha.notas.map((n) => ({ nota: n.escrita, corda: n.corda, casa: n.casa })),
                duracao: 3,
              },
            ]
          : linha.notas.map((n) => ({ nota: n.escrita, corda: n.corda, casa: n.casa, duracao: n.duracao }));
      const r = traduzir({ instrumento: 'guitarra', eventos });
      expect(r.ok, !r.ok ? JSON.stringify(r.erros) : linha.notas.map((n) => n.escrita).join(' ')).toBe(true);
      if (!r.ok) continue;
      linha.notas.forEach((n, i) => {
        const nota = analisarNota(n.escrita);
        expect(nota).not.toBeNull();
        expect(midiNaCasa(n.corda, n.casa)).toBe(nota!.midi);
        expect(n.casa).toBeLessThanOrEqual(22);
        const motor = r.pacote.motor.notas[i];
        expect(motor.midi).toBe(nota!.midi);
        expect(motor.ref).toEqual({ corda: n.corda, casa: n.casa });
      });
    }
  });

  it('mantém as 1112 notas de teclado dentro de Lá0–Dó8', () => {
    for (const n of [...dados.tecladoSeq, ...dados.tecladoAcordes]) {
      const nota = analisarNota(n.escrita);
      expect(nota, n.escrita).not.toBeNull();
      expect(nota!.midi).toBeGreaterThanOrEqual(21);
      expect(nota!.midi).toBeLessThanOrEqual(108);
    }
    expect(dados.tecladoSeq.length).toBe(1112);
  });

  it('reproduz 84/84 acordes e pelo menos 130/139 sequências sem forçar', () => {
    let acordesIguais = 0;
    for (const linha of acordes) {
      const r = traduzir({
        instrumento: 'guitarra',
        eventos: [{ notas: linha.notas.map((n) => n.escrita), duracao: 3 }],
      });
      expect(r.ok).toBe(true);
      if (!r.ok) continue;
      const esperado = linha.notas.map((n) => `${n.escrita}[${n.corda}/${n.casa}]`);
      if (JSON.stringify(r.posicoes) === JSON.stringify(esperado)) acordesIguais++;
    }
    expect(acordesIguais).toBe(84);

    let sequenciasIguais = 0;
    const diferentes: string[] = [];
    for (const linha of sequencias) {
      const r = traduzir({
        instrumento: 'guitarra',
        eventos: linha.notas.map((n) => ({ nota: n.escrita, duracao: n.duracao })),
      });
      expect(r.ok).toBe(true);
      if (!r.ok) continue;
      const esperado = linha.notas.map((n) => `${n.escrita}[${n.corda}/${n.casa}]`);
      if (JSON.stringify(r.posicoes) === JSON.stringify(esperado)) sequenciasIguais++;
      else diferentes.push(esperado.join(' ') + ' → ' + r.posicoes.join(' '));
    }
    expect(sequenciasIguais, diferentes.slice(0, 12).join('\n')).toBeGreaterThanOrEqual(130);
  });
});


// ---------- Repertório sob demanda, prompt enxuto, admin e analisador ----------

const pastaMd = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const TOPICOS = [
  'como_usar', 'notas', 'tom_semitom', 'cromatica', 'escala_maior', 'tonalidades_maior', 'graus', 'modos',
  'menor_natural', 'menor_harmonica', 'menor_melodica', 'triades', 'campo_harmonico', 'como_responder',
];
const TONALIDADES = ['C', 'G', 'D', 'A', 'E', 'B', 'F#', 'Db', 'Ab', 'Eb', 'Bb', 'F', 'modos_C'];
const pastasTemporarias: string[] = [];

function repTemporario() {
  const pasta = mkdtempSync(path.join(os.tmpdir(), 'maestro-admin-'));
  pastasTemporarias.push(pasta);
  const estado = path.join(pasta, 'repertorio-admin.json');
  return { estado, rep: carregarRepertorio({ pasta: pastaMd, caminhoEstado: estado }) };
}

afterEach(() => {
  while (pastasTemporarias.length) rmSync(pastasTemporarias.pop()!, { recursive: true, force: true });
});

describe('repertório sob demanda', () => {
  const rep = carregarRepertorio({ pasta: pastaMd, caminhoEstado: null });

  it('indexa todas as secções dos dois ficheiros .md', () => {
    const um = readFileSync(path.join(pastaMd, '01-material-pedagogico.md'), 'utf8');
    const dois = readFileSync(path.join(pastaMd, '02-demonstracoes.md'), 'utf8');
    const titulos = (md: string) => md.split('\n').filter((l) => l.startsWith('## '));
    expect(rep.base.filter((i) => i.tipo === 'topico').map((i) => i.id)).toEqual(TOPICOS);
    expect(rep.base.filter((i) => i.tipo === 'tonalidade').map((i) => i.id)).toEqual(TONALIDADES);
    expect(titulos(um)).toHaveLength(TOPICOS.length + 1); // + "Pontos para o Filipe", fora do repertório
    expect(titulos(dois)).toHaveLength(TONALIDADES.length);
    for (const item of rep.base) expect(item.conteudo.startsWith('## ')).toBe(true);
    expect(rep.base.some((i) => /pontos para/i.test(i.titulo))).toBe(false);
    expect(rep.caracteresTotais).toBe(um.length + dois.length);
  });

  it('o índice lista tópicos e tonalidades com id e título', () => {
    expect(rep.indiceTexto).toContain('- triades: Tríades e as suas qualidades');
    expect(rep.indiceTexto).toContain('- F#: Fá sustenido maior');
    expect(rep.indiceTexto).toContain('- modos_C:');
    expect(rep.indiceTexto.length).toBeLessThan(2500);
  });

  it('consultarRepertorio devolve a secção pedida', () => {
    const triades = consultarRepertorio(rep, { topico: 'triades' });
    expect(triades.ok && triades.blocos[0].conteudo).toContain('## 9.');
    const c = consultarRepertorio(rep, { tonalidade: 'C' });
    expect(c.ok && c.blocos[0].conteudo).toContain('C4:1 D4:1 E4:1');
    const fs = consultarRepertorio(rep, { tonalidade: 'f#' });
    expect(fs.ok && fs.blocos[0].id).toBe('F#');
    const modos = consultarRepertorio(rep, { tonalidade: 'modos_C', topico: 'modos' });
    expect(modos.ok && modos.blocos).toHaveLength(2);
    expect(modos.ok && modos.blocos[1].conteudo).toContain('Jônio (C)');
    if (c.ok) {
      expect(c.caracteres).toBe(c.blocos[0].conteudo.length);
      expect(c.tokensEstimados).toBe(Math.ceil(c.caracteres / 4));
    }
  });

  it('pedidos inválidos devolvem erro com os ids disponíveis', () => {
    for (const pedido of [{}, { topico: 'nao_existe' }, { tonalidade: 'H' }]) {
      const r = consultarRepertorio(rep, pedido);
      expect(r.ok).toBe(false);
      if (!r.ok) {
        expect(r.topicosDisponiveis).toEqual(TOPICOS);
        expect(r.tonalidadesDisponiveis).toEqual(TONALIDADES);
      }
    }
  });

  it('o esquema da ferramenta chama-se consultar_repertorio', () => {
    const e = esquemaConsultarRepertorio();
    expect(e.function.name).toBe('consultar_repertorio');
    expect(Object.keys(e.function.parameters.properties)).toEqual(['topico', 'tonalidade']);
  });
});

describe('prompt enxuto', () => {
  const rep = carregarRepertorio({ pasta: pastaMd, caminhoEstado: null });
  const prompt = montarPrompt(rep, 'pt-PT', 'teclado');
  const dois = readFileSync(path.join(pastaMd, '02-demonstracoes.md'), 'utf8');
  const um = readFileSync(path.join(pastaMd, '01-material-pedagogico.md'), 'utf8');

  it('não embute os ficheiros didáticos e fica abaixo de 6000 caracteres', () => {
    expect(prompt.length).toBeLessThan(6000);
    expect(Math.ceil(prompt.length / 4)).toBeLessThan(1500);
    expect(prompt).not.toContain('MATERIAL PEDAGÓGICO');
    expect(prompt).not.toContain('Jônio (C)');
    expect(prompt).not.toContain(um.slice(200, 400));
    expect(prompt).not.toContain(dois.slice(300, 500));
    expect(prompt).toContain('consultar_repertorio');
    expect(prompt).toMatch(/não adivinhes/i);
  });

  it('não obriga a repetir a fórmula em cada resposta', () => {
    expect(prompt).not.toMatch(/parte sempre/i);
    expect(prompt).toMatch(/Não repitas a fórmula/);
    expect(prompt.match(/T-T-ST-T-T-T-ST/g)).toHaveLength(1);
  });

  it('põe idioma e instrumento no fim e mantém o prefixo igual', () => {
    const a = blocosPrompt(rep, 'pt-PT', 'teclado');
    const b = blocosPrompt(rep, 'en', 'guitarra');
    expect(a.identidade).toBe(b.identidade);
    expect(a.regrasTocar).toBe(b.regrasTocar);
    expect(a.indiceRepertorio).toBe(b.indiceRepertorio);
    expect(a.contextoSessao).not.toBe(b.contextoSessao);
    expect(a.completo.endsWith(a.contextoSessao)).toBe(true);
    expect(a.contextoSessao).toContain('instrumento actual do aluno é: teclado');
    expect(b.contextoSessao).toContain('guitarra');
    const prefixo = [a.regrasTocar, a.identidade, a.indiceRepertorio].join('\n\n');
    expect(b.completo.startsWith(prefixo)).toBe(true);
    expect(a.identidade + a.regrasTocar + a.indiceRepertorio).not.toMatch(/instrumento actual|selecionou/);
    expect(montarPrompt(rep, 'pt-PT', 'teclado')).toBe(a.completo);
  });
});

describe('contexto do /admin', () => {
  it('devolve todos os blocos, estatísticas e nenhum segredo', () => {
    const antes = process.env.XAI_API_KEY;
    process.env.XAI_API_KEY = 'sk-teste-segredo-123456';
    try {
      const rep = carregarRepertorio({ pasta: pastaMd, caminhoEstado: null });
      const d = dadosContexto(rep, { idioma: 'en', instrumento: 'guitarra', topico: 'triades', tonalidade: 'F#' });
      expect(Object.keys(d.blocos).sort()).toEqual(['completo', 'contextoSessao', 'identidade', 'indiceRepertorio', 'regrasTocar']);
      expect(d.idioma).toBe('en');
      expect(d.instrumento).toBe('guitarra');
      expect(d.blocos.contextoSessao).toContain('guitarra');
      expect(d.estatisticas.caracteresOriginais).toBe(rep.caracteresTotais);
      expect(d.estatisticas.reducaoPercentual).toBeGreaterThan(80);
      expect(d.repertorio).toHaveLength(TOPICOS.length + TONALIDADES.length);
      expect(d.consulta && d.consulta.ok && d.consulta.blocos.map((b) => b.id)).toEqual(['triades', 'F#']);
      const texto = JSON.stringify(d);
      expect(texto).not.toContain('sk-teste-segredo');
      expect(texto).not.toContain('XAI_API_KEY');
    } finally {
      if (antes === undefined) delete process.env.XAI_API_KEY;
      else process.env.XAI_API_KEY = antes;
    }
  });

  it('valores de idioma e instrumento desconhecidos caem nos valores por omissão', () => {
    const rep = carregarRepertorio({ pasta: pastaMd, caminhoEstado: null });
    const d = dadosContexto(rep, { idioma: 'xx', instrumento: 'flauta' });
    expect(d.idioma).toBe('pt-PT');
    expect(d.instrumento).toBe('teclado');
  });
});

describe('gerir repertório (hot-reload + persistência)', () => {
  it('retirar e reativar muda índice, consulta e ficheiro', () => {
    const { rep, estado } = repTemporario();
    expect(existsSync(estado)).toBe(false);
    expect(definirAtivo(rep, 'topico', 'triades', false)).toEqual({ ok: true });
    expect(rep.indiceTexto).not.toContain('- triades:');
    expect(blocosPrompt(rep, 'pt-PT', 'teclado').indiceRepertorio).not.toContain('- triades:');
    const r = consultarRepertorio(rep, { topico: 'triades' });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.erro).toMatch(/retirado/);
    expect(JSON.parse(readFileSync(estado, 'utf8')).desativados.topicos).toEqual(['triades']);

    const reiniciado = carregarRepertorio({ pasta: pastaMd, caminhoEstado: estado });
    expect(reiniciado.indiceTexto).not.toContain('- triades:');

    expect(definirAtivo(rep, 'topico', 'triades', true)).toEqual({ ok: true });
    expect(rep.indiceTexto).toContain('- triades:');
    expect(consultarRepertorio(rep, { topico: 'triades' }).ok).toBe(true);
    expect(JSON.parse(readFileSync(estado, 'utf8')).desativados.topicos).toEqual([]);
  });

  it('adiciona e apaga blocos personalizados, validando os dados', () => {
    const { rep, estado } = repTemporario();
    const novo = { tipo: 'topico', id: 'ritmo_basico', titulo: 'Ritmo básico', conteudo: '## Ritmo básico\nO pulso é o chão da música.' };
    expect(adicionarExtra(rep, novo)).toEqual({ ok: true });
    expect(rep.indiceTexto).toContain('- ritmo_basico: Ritmo básico');
    const c = consultarRepertorio(rep, { topico: 'ritmo_basico' });
    expect(c.ok && c.blocos[0].conteudo).toContain('pulso');
    expect(JSON.parse(readFileSync(estado, 'utf8')).extras).toHaveLength(1);
    expect(carregarRepertorio({ pasta: pastaMd, caminhoEstado: estado }).indiceTexto).toContain('ritmo_basico');

    expect(adicionarExtra(rep, novo).ok).toBe(false); // duplicado
    expect(adicionarExtra(rep, { ...novo, id: 'TRIADES' }).ok).toBe(false); // colide com o material
    expect(adicionarExtra(rep, { ...novo, id: 'com espaço' }).ok).toBe(false);
    expect(adicionarExtra(rep, { ...novo, id: 'x', tipo: 'outro' }).ok).toBe(false);
    expect(adicionarExtra(rep, { ...novo, id: 'y', titulo: 'a\nb' }).ok).toBe(false);
    expect(adicionarExtra(rep, { ...novo, id: 'z', conteudo: '   ' }).ok).toBe(false);
    expect(adicionarExtra(rep, { ...novo, id: 'w', conteudo: 'x'.repeat(20001) }).ok).toBe(false);

    expect(removerExtra(rep, 'topico', 'triades').ok).toBe(false); // material não se apaga
    expect(removerExtra(rep, 'topico', 'ritmo_basico')).toEqual({ ok: true });
    expect(rep.indiceTexto).not.toContain('ritmo_basico');
    expect(consultarRepertorio(rep, { topico: 'ritmo_basico' }).ok).toBe(false);
    expect(JSON.parse(readFileSync(estado, 'utf8')).extras).toEqual([]);
  });

  it('manda um item para a lixeira e restaura-o, e aceita uma regra técnica', () => {
    const { rep, estado } = repTemporario();
    expect(enviarParaLixeira(rep, 'topico', 'triades')).toEqual({ ok: true });
    expect(rep.indiceTexto).not.toContain('- triades:');
    expect(consultarRepertorio(rep, { topico: 'triades' }).ok).toBe(false);
    const gravado = JSON.parse(readFileSync(estado, 'utf8'));
    expect(gravado.lixeira.itens.map((i: { id: string }) => i.id)).toEqual(['triades']);
    expect(restaurarDaLixeira(rep, 'topico', 'triades')).toEqual({ ok: true });
    expect(rep.indiceTexto).toContain('- triades:');
    expect(consultarRepertorio(rep, { topico: 'triades' }).ok).toBe(true);

    const novo = { tipo: 'topico', id: 'ritmo_lixo', titulo: 'Ritmo da lixeira', conteudo: '## Ritmo\nPulso.' };
    expect(adicionarExtra(rep, novo)).toEqual({ ok: true });
    expect(enviarParaLixeira(rep, 'topico', 'ritmo_lixo')).toEqual({ ok: true });
    expect(rep.estado.extras.some((e) => e.id === 'ritmo_lixo')).toBe(false);
    expect(restaurarDaLixeira(rep, 'topico', 'ritmo_lixo')).toEqual({ ok: true });
    expect(rep.estado.extras.some((e) => e.id === 'ritmo_lixo')).toBe(true);

    const antes = blocosPrompt(rep, 'pt-PT', 'teclado').regrasTocar;
    expect(guardarTecnico(rep, { regrasTocar: 'Consulta só o que precisares.', descricaoTocar: null, descricaoConsultar: null })).toEqual({ ok: true });
    expect(blocosPrompt(rep, 'pt-PT', 'teclado').regrasTocar).toBe('Consulta só o que precisares.');
    expect(guardarTecnico(rep, { regrasTocar: null, descricaoTocar: null, descricaoConsultar: null })).toEqual({ ok: true });
    expect(blocosPrompt(rep, 'en', 'guitarra').regrasTocar).toBe(antes);
  });

  it('rejeita toggle de ids desconhecidos e ignora ficheiro de estado corrompido', () => {
    const { rep, estado } = repTemporario();
    expect(definirAtivo(rep, 'topico', 'nao_existe', false).ok).toBe(false);
    expect(definirAtivo(rep, 'x', 'triades', false).ok).toBe(false);
    expect(definirAtivo(rep, 'topico', 'triades', 'sim').ok).toBe(false);
    expect(existsSync(estado)).toBe(false);
    writeFileSync(estado, '{isto não é json');
    const limpo = carregarRepertorio({ pasta: pastaMd, caminhoEstado: estado });
    expect(limpo.indiceTexto).toContain('- triades:');
  });
});

describe('analisador preditivo', () => {
  it('deteta tópicos e tonalidades ativos e risco baixo no prompt atual', () => {
    const rep = carregarRepertorio({ pasta: pastaMd, caminhoEstado: null });
    const a = analisarContexto(rep, 'pt-PT', 'teclado');
    expect(a.dominados.topicos).toMatchObject({ ativos: 14, total: 14 });
    expect(a.dominados.tonalidades).toMatchObject({ ativos: 13, total: 13 });
    expect(a.dominados.maioresAtivas).toBe(12);
    expect(a.repeticao.risco).toBe('baixo');
    expect(a.repeticao.temProtecao).toBe(true);
    expect(a.repeticao.formulaOcorrencias).toBe(1);
    expect(a.lacunas.nivel).toBe('ok');
    expect(a.orcamento.tokensPrompt).toBeLessThan(1500);
    expect(a.orcamento.reducaoPercentual).toBeGreaterThan(80);
    expect(a.comoResponde.join(' ')).toMatch(/consulta o repertório/i);
    expect(a.resumo).toMatch(/14\/14 tópicos/);
    expect(JSON.stringify(a)).not.toContain('XAI_API_KEY');
    // o tópico consultável "como_responder" manda ir primeiro ao intervalo
    expect(a.repeticao.fontesConsultaveis.map((f) => f.id)).toContain('como_responder');
  });

  it('o prompt antigo seria risco alto', () => {
    const antigo = 'Comportamento:\n- Parte sempre do intervalo da escala maior: T-T-ST-T-T-T-ST (tom, tom, semitom, tom, tom, tom, semitom).\n- Depois liga a pergunta a esse intervalo.';
    const r = analisarRepeticao(antigo);
    expect(r.risco).toBe('alto');
    expect(r.temProtecao).toBe(false);
    expect(r.imperativos.some((i) => i.pertoDaFormula)).toBe(true);
  });

  it('assinala lacunas quando se retiram itens', () => {
    const { rep } = repTemporario();
    definirAtivo(rep, 'topico', 'escala_maior', false);
    for (const g of ['modos', 'menor_natural', 'menor_harmonica', 'menor_melodica', 'triades', 'campo_harmonico']) definirAtivo(rep, 'topico', g, false);
    definirAtivo(rep, 'tonalidade', 'F#', false);
    definirAtivo(rep, 'tonalidade', 'modos_C', false);
    definirAtivo(rep, 'topico', 'como_responder', false);
    const a = analisarContexto(rep, 'pt-PT', 'guitarra');
    const texto = a.lacunas.itens.map((l) => l.texto).join('\n');
    expect(a.lacunas.nivel).toBe('critico');
    expect(a.lacunas.itens.some((l) => l.gravidade === 'critico' && /escala_maior/.test(l.texto))).toBe(true);
    expect(texto).toMatch(/Modos: sem nenhum item ativo/);
    expect(texto).toMatch(/Escalas menores: sem nenhum item ativo/);
    expect(texto).toMatch(/Harmonia .*sem nenhum item ativo/);
    expect(texto).toMatch(/Faltam 1 das 12 tonalidades maiores: F#/);
    expect(a.dominados.maioresAtivas).toBe(11);
    expect(a.dominados.retirados.map((i) => i.id)).toContain('F#');
    expect(a.repeticao.fontesConsultaveis).toHaveLength(0);
  });

  it('deteta um bloco personalizado grande a pesar no orçamento', () => {
    const { rep } = repTemporario();
    adicionarExtra(rep, { tipo: 'topico', id: 'grande', titulo: 'Grande', conteudo: 'palavra '.repeat(2500) });
    const a = analisarContexto(rep, 'en', 'teclado');
    expect(a.dominados.topicos.ativos).toBe(15);
    expect(a.orcamento.consultaMaior?.id).toBe('grande');
    expect(a.lacunas.itens.some((l) => /personalizado/.test(l.texto))).toBe(true);
  });
});

