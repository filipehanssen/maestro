import { createMaestro, type EstadoEsfera } from '../esfera/esfera.js';
import { criarI18n, idiomaInicial, type Idioma } from '../i18n/index.js';
import { criarMotor } from '../som/motor.js';
import { traduzir } from '../tradutor/index.js';
import type { Pacote } from '../tradutor/tipos.js';
import { criarGaveta } from './gaveta.js';
import { envelopeVoz, seguirAtaque } from './voz-envelope.js';
import { icone, type NomeIcone } from './icones.js';
import { formatar } from './texto.js';

type Papel = 'aluno' | 'maestro';
interface SegmentoGuardado {
  tipo: 'texto' | 'demo';
  texto?: string;
  pacote?: Pacote;
}
interface Memoria {
  id: number;
  papel: Papel;
  texto: string;
  local?: boolean;
  sistema?: boolean;
  segmentos?: SegmentoGuardado[];
}
type SegmentoFluxo =
  | { tipo: 'texto'; texto: string; completo: boolean }
  | { tipo: 'play'; pacote: Pacote };

interface NoMensagem {
  artigo: HTMLElement;
  texto: HTMLElement;
  demos: HTMLElement;
}

const CHAVE_CONVERSA = 'maestro-conversa';
const CHAVE_EPOCH = 'maestro-memoria-epoch';
const MARCA_HISTORICO = 'maestro-historico-v';
const CHAVE_INSTRUMENTO = 'maestro-instrumento';
const CHAVE_VOZ = 'maestro-voz';
const CHAVE_AVISO_MIC = 'maestro-aviso-microfone';

export function arrancar() {
  const i18n = criarI18n(idiomaInicial());
  document.documentElement.lang = i18n.idioma;
  document.title = i18n.t('titulo');

  let memoria = lerMemoria();
  let proximoId = memoria.reduce((m, item) => Math.max(m, item.id), 0) + 1;
  const temHistorico = memoria.some((m) => m.papel === 'aluno');
  if (!memoria.length) memoria = [{ id: proximoId++, papel: 'maestro', texto: i18n.t('boasVindas'), sistema: true }];

  const app = document.querySelector('#app') as HTMLElement;
  app.className = 'app';
  app.replaceChildren();

  const topo = document.createElement('header');
  topo.className = 'topo';
  const marca = document.createElement('img');
  marca.className = 'marca';
  marca.src = '/logo-maestro.png';
  marca.alt = i18n.t('marca.alt');
  const canto = document.createElement('div');
  canto.className = 'canto-admin';
  const adminLink = document.createElement('a');
  adminLink.className = 'admin-atalho';
  adminLink.href = '/admin';
  const grupoIdioma = document.createElement('div');
  grupoIdioma.className = 'seletor idioma-topo';
  grupoIdioma.setAttribute('role', 'radiogroup');
  canto.append(adminLink, grupoIdioma);
  topo.append(marca, canto);

  const principal = document.createElement('div');
  principal.className = 'principal';
  const colunaMaestro = document.createElement('div');
  colunaMaestro.className = 'coluna-maestro';
  const palco = document.createElement('div');
  palco.className = 'esfera-palco' + (temHistorico ? ' compacto' : '');
  const canvas = document.createElement('canvas');
  canvas.className = 'esfera-canvas';
  const legenda = document.createElement('p');
  legenda.className = 'legenda sr';
  legenda.setAttribute('aria-live', 'polite');
  palco.append(canvas, legenda);
  colunaMaestro.append(palco);

  const coluna = document.createElement('div');
  coluna.className = 'coluna-dialogo';
  const lista = document.createElement('div');
  lista.className = 'lista';
  lista.setAttribute('role', 'log');
  lista.setAttribute('aria-live', 'polite');
  lista.setAttribute('aria-relevant', 'additions');
  const pensar = document.createElement('div');
  pensar.className = 'pensar';
  pensar.setAttribute('role', 'status');
  pensar.hidden = true;
  const pensarTexto = document.createElement('span');
  pensarTexto.className = 'sr';
  for (let i = 0; i < 3; i++) pensar.append(document.createElement('i'));
  pensar.querySelectorAll('i').forEach((n) => n.classList.add('ponto-pensar'));
  pensar.append(pensarTexto);
  const atalhos = document.createElement('div');
  atalhos.className = 'atalhos';
  atalhos.setAttribute('role', 'group');
  const notaMic = document.createElement('p');
  notaMic.className = 'nota-mic';
  notaMic.hidden = true;
  const entrada = document.createElement('form');
  entrada.className = 'entrada';
  const rotuloCampo = document.createElement('label');
  rotuloCampo.className = 'sr';
  rotuloCampo.htmlFor = 'campo-maestro';
  const campo = document.createElement('textarea');
  campo.className = 'campo';
  campo.id = 'campo-maestro';
  campo.rows = 1;
  const voz = botaoIcone('voz icone-botao', 'voz-on');
  voz.setAttribute('aria-pressed', 'false');
  const mic = botaoIcone('mic icone-botao', 'mic');
  mic.setAttribute('aria-pressed', 'false');
  const enviarBtn = document.createElement('button');
  enviarBtn.type = 'submit';
  enviarBtn.className = 'enviar';
  const rotuloEnviar = document.createElement('span');
  rotuloEnviar.className = 'rotulo-botao';
  enviarBtn.append(icone('enviar'), rotuloEnviar);
  entrada.append(rotuloCampo, campo, voz, mic, enviarBtn);
  coluna.append(lista, pensar, notaMic, entrada);
  principal.append(colunaMaestro, coluna);

  const gavetaEl = document.createElement('section');
  gavetaEl.className = 'gaveta';
  app.append(topo, principal, gavetaEl);

  const dev = new URLSearchParams(location.search).get('dev') === '1';
  let painel: HTMLTextAreaElement | null = null;
  let saidaDev: HTMLElement | null = null;
  if (dev) {
    const caixa = document.createElement('details');
    caixa.className = 'dev';
    const sumario = document.createElement('summary');
    const ajuda = document.createElement('p');
    painel = document.createElement('textarea');
    saidaDev = document.createElement('pre');
    saidaDev.className = 'dev-saida';
    const tocar = document.createElement('button');
    tocar.type = 'button';
    const limpar = document.createElement('button');
    limpar.type = 'button';
    caixa.append(sumario, ajuda, painel, tocar, limpar, saidaDev);
    coluna.insertBefore(caixa, lista);
    const pintarDev = () => {
      sumario.textContent = i18n.t('dev.titulo');
      ajuda.textContent = i18n.t('dev.ajuda');
      tocar.textContent = i18n.t('dev.tocar');
      limpar.textContent = i18n.t('dev.limpar');
    };
    pintarDev();
    tocar.addEventListener('click', () => {
      const r = traduzir(painel!.value);
      if (!r.ok) saidaDev!.textContent = JSON.stringify(r.erros, null, 2);
      else {
        saidaDev!.textContent = JSON.stringify(r.pacote, null, 2);
        void ouvirPacote(r.pacote, null, null);
      }
    });
    limpar.addEventListener('click', () => {
      painel!.value = '';
      saidaDev!.textContent = '';
    });
    i18n.aoMudar(pintarDev);
  }

  const idiomas: HTMLButtonElement[] = [];
  for (const [valor, chave] of [['pt-PT', 'idioma.pt'], ['en', 'idioma.en']] as const) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'seletor-opcao';
    b.dataset.valor = valor;
    b.setAttribute('role', 'radio');
    b.addEventListener('click', () => i18n.setIdioma(valor));
    b.addEventListener('keydown', (ev) => {
      if (ev.key !== 'ArrowRight' && ev.key !== 'ArrowLeft') return;
      ev.preventDefault();
      const outro: Idioma = valor === 'en' ? 'pt-PT' : 'en';
      i18n.setIdioma(outro);
      grupoIdioma.querySelector<HTMLButtonElement>(`[data-valor="${outro}"]`)?.focus();
    });
    idiomas.push(b);
    grupoIdioma.append(b);
  }

  let instrumento: 'teclado' | 'guitarra' = sessionStorage.getItem(CHAVE_INSTRUMENTO) === 'guitarra' ? 'guitarra' : 'teclado';
  let vozLigada = localStorage.getItem(CHAVE_VOZ) !== '0';
  let geracao = 0;
  let estado: EstadoEsfera = 'wake';
  let ocupado = false;
  let aOuvir = false;
  let aTocar = false;
  let cancelarDitado = false;
  let recolhidaPeloAluno = false;
  let gavetaAntesDoTeclado = false;
  let tecladoAberto = false;
  let atalhosVisiveis = !temHistorico;
  const motor = criarMotor();
  const gaveta = criarGaveta(gavetaEl, i18n);
  const nos = new Map<number, NoMensagem>();
  const cortes: AbortController[] = [];
  let libertar = () => {};
  let reconhecimento: { stop: () => void } | null = null;
  let alturaCheia = window.visualViewport?.height ?? window.innerHeight;

  const esfera = createMaestro(canvas, (novo) => {
    estado = novo;
    const chave = novo === 'listen' ? 'estado_ouvir' : novo === 'think' ? 'estado_pensar' : novo === 'speak' ? 'estado_falar' : '';
    legenda.textContent = chave ? i18n.t(chave) : '';
  }, { light: 1.35, particles: 2700 });
  canvas.setAttribute('role', 'img');
  canvas.setAttribute('aria-label', i18n.t('esfera.rotulo'));

  gaveta.definirInstrumento(instrumento);
  gaveta.aoMudarInstrumento((id) => {
    instrumento = id;
    sessionStorage.setItem(CHAVE_INSTRUMENTO, id);
  });
  gaveta.aoRecolher((fechada) => {
    recolhidaPeloAluno = fechada;
  });
  gaveta.aoTocar((toque) => {
    void motor.preparar().then((audio) => {
      if (audio.state !== 'running') return;
      motor.tocar([{
        evento: 0,
        t_ms: 0,
        dur_ms: toque.dur_ms,
        midi: toque.midi,
        freq_hz: toque.freq,
        vel: 0.8,
        ref: toque.ref,
      }], toque.instrumento);
      esfera.playNote();
    }).catch(() => undefined);
  });

  function novoCorte() {
    const c = new AbortController();
    cortes.push(c);
    return c;
  }

  function modoParar() {
    return ocupado || aOuvir || aTocar;
  }

  function temAluno() {
    return memoria.some((m) => m.papel === 'aluno' && !m.local);
  }

  function juntoAoFim() {
    return lista.scrollHeight - lista.scrollTop - lista.clientHeight <= 48;
  }

  function descer() {
    lista.scrollTop = lista.scrollHeight;
  }

  function pintarAjustes() {
    adminLink.textContent = i18n.t('admin.atalho');
    adminLink.setAttribute('aria-label', i18n.t('admin.atalho_rotulo'));
    grupoIdioma.setAttribute('aria-label', i18n.t('ajustes_idioma'));
    for (const b of idiomas) {
      const valor = b.dataset.valor;
      const ativo = (valor === 'en' && i18n.idioma === 'en') || (valor === 'pt-PT' && i18n.idioma === 'pt-PT');
      b.setAttribute('aria-checked', ativo ? 'true' : 'false');
      b.tabIndex = ativo ? 0 : -1;
      b.textContent = i18n.t(valor === 'en' ? 'idioma.en' : 'idioma.pt');
    }
    rotuloCampo.textContent = i18n.t('campo_rotulo');
    campo.placeholder = i18n.t('entrada.placeholder');
    voz.setAttribute('aria-label', i18n.t('voz_botao'));
    voz.setAttribute('aria-pressed', vozLigada ? 'true' : 'false');
    voz.replaceChildren(icone(vozLigada ? 'voz-on' : 'voz-off'));
    mic.setAttribute('aria-label', i18n.t('mic_falar'));
    pensarTexto.textContent = i18n.t('pensando_status');
    atalhos.setAttribute('aria-label', i18n.t('atalhos_grupo'));
    canvas.setAttribute('aria-label', i18n.t('esfera.rotulo'));
    marca.alt = i18n.t('marca.alt');
    pintarBotao();
    pintarAtalhos();
  }

  function pintarBotao() {
    const pararAgora = modoParar();
    const vazio = campo.value.trim() === '';
    enviarBtn.classList.toggle('modo-parar', pararAgora);
    enviarBtn.disabled = !pararAgora && vazio;
    enviarBtn.type = pararAgora ? 'button' : 'submit';
    const texto = i18n.t(pararAgora ? 'parar' : 'enviar');
    rotuloEnviar.textContent = texto;
    enviarBtn.setAttribute('aria-label', texto);
    enviarBtn.replaceChildren(icone(pararAgora ? 'parar' : 'enviar'), rotuloEnviar);
  }

  function pintarAtalhos() {
    if (!atalhosVisiveis) {
      atalhos.remove();
      return;
    }
    if (!atalhos.isConnected) lista.append(atalhos);
    atalhos.replaceChildren();
    const icones: NomeIcone[] = ['atalho-1', 'atalho-2', 'atalho-3', 'atalho-4'];
    for (let i = 0; i < 4; i++) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'atalho';
      const texto = i18n.t(`atalho_${i + 1}`);
      const span = document.createElement('span');
      span.textContent = texto;
      b.append(icone(icones[i]), span);
      b.addEventListener('click', () => void enviar(texto));
      atalhos.append(b);
    }
  }

  function esconderAtalhos() {
    if (!atalhosVisiveis) return;
    atalhosVisiveis = false;
    const reduzido = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    atalhos.classList.add('a-sumir');
    const tirar = () => atalhos.remove();
    if (reduzido) tirar();
    else window.setTimeout(tirar, 200);
    compactar(true);
  }

  function compactar(animar: boolean) {
    if (palco.classList.contains('compacto') && !animar) return;
    const movel = window.matchMedia('(max-width: 899px)').matches;
    const reduzido = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (animar && movel && !reduzido && !palco.classList.contains('compacto')) {
      palco.dataset.transicao = '1';
      const r = parseFloat(getComputedStyle(palco).getPropertyValue('--r-esfera')) || 1;
      const alvo = Math.min(palco.clientWidth * 0.32, 49);
      canvas.style.transformOrigin = '50% 49%';
      canvas.style.transition = 'transform 640ms cubic-bezier(.22,.8,.24,1)';
      canvas.style.transform = `scale(${Math.max(0.2, Math.min(1, alvo / r))})`;
      const fim = () => {
        if (palco.dataset.transicao !== '1') return;
        delete palco.dataset.transicao;
        canvas.style.transition = 'none';
        canvas.style.transform = '';
      };
      palco.addEventListener('transitionend', (ev) => {
        if (ev.propertyName === 'height') fim();
      });
      window.setTimeout(fim, 800);
    }
    palco.classList.add('compacto');
  }

  function restaurarPalco() {
    if (temAluno()) return;
    delete palco.dataset.transicao;
    canvas.style.transform = '';
    palco.classList.remove('compacto');
  }

  function garantirNo(msg: Memoria): NoMensagem {
    const existente = nos.get(msg.id);
    if (existente) return existente;
    const artigo = document.createElement('article');
    artigo.className = `mensagem mensagem-${msg.papel}`;
    artigo.dataset.id = String(msg.id);
    if (msg.papel === 'maestro') {
      const autor = document.createElement('p');
      autor.className = 'autor';
      const bola = document.createElement('span');
      bola.className = 'mini-esfera';
      bola.setAttribute('aria-hidden', 'true');
      const nome = document.createElement('span');
      nome.className = 'nome-autor';
      nome.textContent = i18n.t('autor_maestro');
      autor.append(bola, nome);
      artigo.append(autor);
    } else artigo.setAttribute('aria-label', i18n.t('autor_aluno'));
    const bolha = document.createElement('div');
    bolha.className = 'bolha';
    const texto = document.createElement('div');
    texto.className = 'texto';
    const demos = document.createElement('div');
    demos.className = 'demos';
    bolha.append(texto, demos);
    artigo.append(bolha);
    const no = { artigo, texto, demos };
    nos.set(msg.id, no);
    if (atalhos.isConnected) lista.insertBefore(artigo, atalhos);
    else lista.append(artigo);
    marcarEspacos();
    return no;
  }

  function marcarEspacos() {
    let anterior = '';
    for (const artigo of lista.querySelectorAll<HTMLElement>('.mensagem')) {
      const papel = artigo.classList.contains('mensagem-aluno') ? 'aluno' : 'maestro';
      artigo.classList.toggle('mesmo', papel === anterior);
      anterior = papel;
    }
  }

  function pintarTexto(caixa: HTMLElement, texto: string, frase: string | null = null) {
    caixa.innerHTML = formatar(texto);
    if (!frase) return;
    const limpa = frase.replace(/\*\*/g, '').trim();
    const plano = caixa.textContent ?? '';
    const em = plano.indexOf(limpa);
    if (em >= 0) envolver(caixa, em, em + limpa.length);
  }

  function sincronizarMensagem(msg: Memoria) {
    const no = garantirNo(msg);
    pintarTexto(no.texto, msg.texto);
    if (msg.papel === 'maestro') {
      const nome = no.artigo.querySelector('.nome-autor');
      if (nome) nome.textContent = i18n.t('autor_maestro');
    }
    no.demos.replaceChildren();
    for (const seg of msg.segmentos ?? []) {
      if (seg.tipo === 'demo') no.demos.append(cartaoDemo(msg, seg.pacote));
    }
  }

  function cartaoDemo(msg: Memoria, pacote?: Pacote) {
    const cartao = document.createElement('div');
    cartao.className = 'demo';
    const linha = document.createElement('div');
    linha.className = 'demo-linha';
    const titulo = document.createElement('p');
    titulo.className = 'demo-titulo';
    titulo.textContent = pacote?.titulo || i18n.t('demo_sem_titulo');
    linha.append(titulo);
    const eventos = pacote?.visual.eventos ?? [];
    const unico = eventos.length === 1 ? eventos[0].rotulo : null;
    if (unico) {
      const chip = document.createElement('span');
      chip.className = 'chip-rotulo';
      chip.textContent = unico;
      linha.append(chip);
    }
    cartao.append(linha);
    if (pacote) {
      const botao = document.createElement('button');
      botao.type = 'button';
      botao.className = 'ouvir';
      const rotulo = document.createElement('span');
      rotulo.textContent = i18n.t('ouvir_de_novo');
      botao.append(icone('play'), rotulo);
      botao.addEventListener('click', () => void ouvirPacote(pacote, botao, nos.get(msg.id)?.artigo ?? null));
      cartao.append(botao);
    }
    return cartao;
  }

  function limparConversa() {
    sessionStorage.removeItem(CHAVE_CONVERSA);
    sessionStorage.setItem(MARCA_HISTORICO, '2');
    proximoId += 1;
    memoria = [{ id: proximoId++, papel: 'maestro', texto: i18n.t('boasVindas'), sistema: true }];
    nos.clear();
    lista.replaceChildren();
    pintarTudo();
  }

  async function alinharEpoch(): Promise<void> {
    try {
      const res = await fetch('/api/memoria', { cache: 'no-store' });
      if (!res.ok) return;
      const dados = (await res.json()) as { epoch?: number };
      const epoch = String(dados.epoch ?? 1);
      if (localStorage.getItem(CHAVE_EPOCH) === epoch) return;
      localStorage.setItem(CHAVE_EPOCH, epoch);
      if (memoria.some((m) => m.papel === 'aluno' && !m.local)) limparConversa();
    } catch {
      /* sem servidor, a conversa local mantém-se */
    }
  }

  function pintarTudo() {
    for (const msg of memoria) sincronizarMensagem(msg);
    pintarAjustes();
  }

  function guardar() {
    const uteis = memoria.filter((m) => !m.local && !m.sistema);
    try {
      sessionStorage.setItem(CHAVE_CONVERSA, JSON.stringify(uteis));
    } catch {
      try {
        const sem = uteis.map((m) => ({
          ...m,
          segmentos: m.segmentos?.map((s) => (s.tipo === 'demo' ? { tipo: 'demo' as const } : s)),
        }));
        sessionStorage.setItem(CHAVE_CONVERSA, JSON.stringify(sem));
      } catch {
        /* fica só em memória */
      }
    }
  }

  function adicionar(papel: Papel, texto: string, extra: Partial<Memoria> = {}) {
    const msg: Memoria = { id: proximoId++, papel, texto, ...extra };
    memoria.push(msg);
    if (!msg.local && !msg.sistema) guardar();
    const seguir = juntoAoFim() || papel === 'aluno';
    garantirNo(msg);
    sincronizarMensagem(msg);
    if (seguir) descer();
    return msg;
  }

  function definirEstado(novo: EstadoEsfera) {
    if (estado === novo) return;
    esfera.setState(novo);
  }

  function gesto() {
    void motor.preparar();
  }

  async function reproduzir(pacote: Pacote, g: number, artigo: HTMLElement | null) {
    if (pacote.instrumento === 'teclado' || pacote.instrumento === 'guitarra') {
      instrumento = pacote.instrumento;
      sessionStorage.setItem(CHAVE_INSTRUMENTO, instrumento);
      gaveta.definirInstrumento(instrumento);
    }
    gaveta.mostrar(pacote);
    artigo?.classList.add('em-reproducao');
    aTocar = true;
    pintarBotao();
    const audio = await motor.preparar();
    if (g !== geracao) {
      aTocar = false;
      artigo?.classList.remove('em-reproducao');
      return;
    }
    const t0 = motor.tocar(pacote.motor.notas, pacote.instrumento);
    const pulsos = new Set<number>();
    let ultimaExtensao = 0;
    let eventoActual = '';
    await new Promise<void>((resolver) => {
      const passo = () => {
        if (g !== geracao) {
          gaveta.acender(null);
          resolver();
          return;
        }
        const ouvido = audio.currentTime - (audio.outputLatency || 0);
        const ms = (ouvido - t0) * 1000;
        const evento = pacote.visual.eventos.find((e) => ms >= e.t_ms && ms < e.t_ms + e.dur_ms) ?? null;
        const marca = evento ? `${evento.t_ms}` : '';
        if (marca !== eventoActual) {
          eventoActual = marca;
          gaveta.acender(evento);
        }
        for (const pulso of pacote.esfera.pulsos) {
          if (ms >= pulso.t_ms && !pulsos.has(pulso.t_ms)) {
            pulsos.add(pulso.t_ms);
            esfera.playNote();
            ultimaExtensao = ms;
          }
        }
        if (estado === 'music' && ms - ultimaExtensao > 3000 && ms < pacote.duracao_total_ms) {
          esfera.setState('music');
          ultimaExtensao = ms;
        }
        if (ms >= pacote.duracao_total_ms) {
          gaveta.acender(null);
          resolver();
          return;
        }
        requestAnimationFrame(passo);
      };
      requestAnimationFrame(passo);
    });
    aTocar = false;
    artigo?.classList.remove('em-reproducao');
    pintarBotao();
  }

  async function falar(texto: string, g: number, artigo: HTMLElement | null, caixa: HTMLElement | null, completo: string) {
    artigo?.classList.add('em-reproducao');
    let quadro = 0;
    try {
      if (!vozLigada || !texto.trim()) return;
      const frases = dividirFrases(texto);
      const ctrl = novoCorte();
      const res = await fetch('/api/voz', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ texto, idioma: i18n.idioma }),
        signal: ctrl.signal,
      });
      if (g !== geracao) return;
      if (!res.ok) throw new Error('voz');
      const dados = await res.arrayBuffer();
      const audio = await motor.preparar();
      const buffer = await audio.decodeAudioData(dados.slice(0));
      if (g !== geracao) return;
      const env = envelopeVoz(buffer);
      const latencia = (motor.relogio().latencia || 0) * 1000;
      const inicio = performance.now();
      const dur = Math.max(0.2, buffer.duration) * 1000;
      let mostrado = 0;
      definirEstado('speak');
      esfera.setVoz(0);
      const seguirFrase = () => {
        if (g !== geracao) return;
        const decorrido = performance.now() - inicio - latencia;
        if (decorrido < 0) {
          esfera.setVoz(0);
        } else {
          const i = Math.min(env.length - 1, Math.max(0, Math.floor(decorrido / 20)));
          mostrado = seguirAtaque(mostrado, env[i] ?? 0);
          esfera.setVoz(mostrado);
        }
        if (caixa) {
          const frac = Math.max(0, decorrido) / dur;
          const escolhida = frases.find((f) => {
            const de = f.inicio / Math.max(1, texto.length);
            const ate = Math.max(de + 0.001, f.fim / Math.max(1, texto.length));
            return frac >= de && frac < ate;
          });
          pintarTexto(caixa, completo, escolhida ? texto.slice(escolhida.inicio, escolhida.fim) : null);
        }
        if (decorrido < dur) quadro = requestAnimationFrame(seguirFrase);
      };
      quadro = requestAnimationFrame(seguirFrase);
      await motor.tocarBuffer(buffer);
      if (caixa) pintarTexto(caixa, completo, null);
    } catch {
      if (g !== geracao) return;
      await esperar(Math.max(400, (Math.max(8, texto.length) / 15) * 1000), g);
    } finally {
      cancelAnimationFrame(quadro);
      esfera.setVoz(0);
      artigo?.classList.remove('em-reproducao');
    }
  }

  function esperar(ms: number, g: number) {
    return new Promise<void>((resolver) => {
      const id = window.setTimeout(resolver, ms);
      const ver = window.setInterval(() => {
        if (g !== geracao) {
          clearTimeout(id);
          clearInterval(ver);
          resolver();
        }
      }, 80);
      window.setTimeout(() => clearInterval(ver), ms + 30);
    });
  }

  async function ouvirPacote(pacote: Pacote, botao: HTMLButtonElement | null, artigo: HTMLElement | null) {
    parar();
    const g = geracao;
    if (botao) {
      botao.setAttribute('aria-disabled', 'true');
      const rotulo = botao.querySelector('span');
      if (rotulo) rotulo.textContent = i18n.t('a_tocar');
    }
    await reproduzir(pacote, g, artigo);
    if (botao && g === geracao) {
      botao.removeAttribute('aria-disabled');
      const rotulo = botao.querySelector('span');
      if (rotulo) rotulo.textContent = i18n.t('ouvir_de_novo');
    }
  }

  async function enviar(texto: string) {
    const limpo = texto.trim();
    if (!limpo || modoParar()) return;
    await alinharEpoch();
    const primeiro = !temAluno();
    gesto();
    campo.value = '';
    adicionar('aluno', limpo);
    if (primeiro) esconderAtalhos();
    ocupado = true;
    pintarBotao();
    const g = ++geracao;
    definirEstado('think');
    pensar.hidden = false;
    const msg = adicionar('maestro', '', { local: true, segmentos: [] });
    const no = nos.get(msg.id)!;
    no.artigo.hidden = true;
    const historico = memoria.filter((m) => !m.local && !m.sistema && m.texto).slice(-20).map((m) => ({
      role: m.papel === 'aluno' ? 'user' : 'assistant',
      content: m.texto,
    }));
    const ctrl = novoCorte();
    const segmentos: SegmentoFluxo[] = [];
    let resposta = '';
    let fechado = false;
    let seguir = true;
    let viuAlgo = false;
    let acordar = () => {};
    const sinal = () => acordar();
    const consumir = (async () => {
      let i = 0;
      while (g === geracao && seguir) {
        const seg = segmentos[i];
        if (!seg || (seg.tipo === 'texto' && !seg.completo && !fechado)) {
          if (!seg && fechado) return;
          await new Promise<void>((resolver) => {
            acordar = resolver;
            libertar = resolver;
          });
          continue;
        }
        if (seg.tipo === 'texto') await falar(seg.texto, g, no.artigo, no.texto, msg.texto);
        else await reproduzir(seg.pacote, g, no.artigo);
        i += 1;
      }
    })();
    try {
      const res = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ mensagens: historico, idioma: i18n.idioma, instrumento }),
        signal: ctrl.signal,
      });
      if (g !== geracao) return;
      if (res.status === 413) throw Object.assign(new Error('pedido'), { codigo: 'pedido_grande' });
      if (!res.ok || !res.body) throw Object.assign(new Error('rede'), { codigo: 'rede' });
      const leitor = res.body.getReader();
      const dec = new TextDecoder();
      let buf = '';
      let evento = 'message';
      while (true) {
        const { done, value } = await leitor.read();
        if (done || g !== geracao) break;
        buf += dec.decode(value, { stream: true });
        const linhas = buf.split('\n');
        buf = linhas.pop() ?? '';
        for (const linhaBruta of linhas) {
          if (linhaBruta.startsWith('event:')) evento = linhaBruta.slice(6).trim();
          else if (linhaBruta.startsWith('data:')) {
            const dados = JSON.parse(linhaBruta.slice(5).trim()) as { t?: string; codigo?: string; pacote?: Pacote };
            if (evento === 'texto' && dados.t) {
              if (!viuAlgo) {
                viuAlgo = true;
                pensar.hidden = true;
                no.artigo.hidden = false;
              }
              const seguirScroll = juntoAoFim();
              resposta += dados.t;
              msg.texto = resposta;
              pintarTexto(no.texto, resposta);
              if (seguirScroll) descer();
              const ult = segmentos[segmentos.length - 1];
              if (!ult || ult.tipo !== 'texto' || ult.completo) segmentos.push({ tipo: 'texto', texto: dados.t, completo: false });
              else ult.texto += dados.t;
              sinal();
            } else if (evento === 'play' && dados.pacote) {
              if (!viuAlgo) {
                viuAlgo = true;
                pensar.hidden = true;
                no.artigo.hidden = false;
              }
              const ult = segmentos[segmentos.length - 1];
              if (ult && ult.tipo === 'texto') ult.completo = true;
              segmentos.push({ tipo: 'play', pacote: dados.pacote });
              msg.segmentos = [...(msg.segmentos ?? []), { tipo: 'demo', pacote: dados.pacote }];
              no.demos.append(cartaoDemo(msg, dados.pacote));
              if (juntoAoFim()) descer();
              sinal();
            } else if (evento === 'erro') {
              throw Object.assign(new Error(dados.codigo || 'rede'), { codigo: dados.codigo || 'rede' });
            }
          } else if (!linhaBruta.trim()) evento = 'message';
        }
      }
      const ult = segmentos[segmentos.length - 1];
      if (ult && ult.tipo === 'texto') ult.completo = true;
      fechado = true;
      sinal();
      await consumir;
      if (g !== geracao) return;
      msg.local = false;
      msg.texto = resposta;
      if (!resposta && !(msg.segmentos ?? []).length) {
        memoria = memoria.filter((m) => m.id !== msg.id);
        no.artigo.remove();
        nos.delete(msg.id);
      }
      guardar();
      if (estado === 'speak' || estado === 'think' || estado === 'music') definirEstado('idle');
    } catch (erro) {
      seguir = false;
      fechado = true;
      sinal();
      if (g !== geracao) return;
      const codigo = (erro as { codigo?: string }).codigo || 'rede';
      const chave = codigo === 'sem_chave' ? 'erro.semChave'
        : codigo === 'chave' ? 'erro.chave'
        : codigo === 'limite' ? 'erro.limite'
        : codigo === 'limite_dia' ? 'erro.limiteDia'
        : codigo === 'pedido_grande' ? 'erro.pedidoGrande'
        : codigo === 'tempo' ? 'erro.tempo'
        : 'erro.rede';
      memoria = memoria.filter((m) => m.id !== msg.id);
      no.artigo.remove();
      nos.delete(msg.id);
      adicionar('maestro', i18n.t(chave));
      definirEstado('idle');
    } finally {
      pensar.hidden = true;
      if (g === geracao) {
        ocupado = false;
        pintarBotao();
      }
    }
  }

  function parar() {
    geracao += 1;
    libertar();
    for (const c of cortes) c.abort();
    cortes.length = 0;
    if (reconhecimento) {
      cancelarDitado = true;
      reconhecimento.stop();
    }
    motor.parar();
    gaveta.acender(null);
    ocupado = false;
    aTocar = false;
    pensar.hidden = true;
    for (const msg of memoria.filter((m) => m.local)) {
      nos.get(msg.id)?.artigo.remove();
      nos.delete(msg.id);
    }
    memoria = memoria.filter((m) => !m.local);
    document.querySelectorAll('.em-reproducao').forEach((n) => n.classList.remove('em-reproducao'));
    document.querySelectorAll('.ouvir[aria-disabled="true"]').forEach((n) => {
      n.removeAttribute('aria-disabled');
      const rotulo = n.querySelector('span');
      if (rotulo) rotulo.textContent = i18n.t('ouvir_de_novo');
    });
    pintarBotao();
    definirEstado('idle');
  }

  function ouvir() {
    const Rec = (window as unknown as { SpeechRecognition?: new () => RecTipo; webkitSpeechRecognition?: new () => RecTipo }).SpeechRecognition
      || (window as unknown as { webkitSpeechRecognition?: new () => RecTipo }).webkitSpeechRecognition;
    if (!Rec || aOuvir) return;
    gesto();
    if (!localStorage.getItem(CHAVE_AVISO_MIC)) {
      notaMic.hidden = false;
      notaMic.textContent = i18n.t('nota_microfone');
      localStorage.setItem(CHAVE_AVISO_MIC, '1');
    }
    const rec = new Rec();
    reconhecimento = rec;
    rec.lang = i18n.idioma === 'en' ? 'en-US' : 'pt-PT';
    rec.interimResults = true;
    rec.onresult = (ev) => {
      let frase = '';
      for (let i = 0; i < ev.results.length; i++) frase += ev.results[i][0].transcript;
      campo.value = frase;
      pintarBotao();
    };
    rec.onerror = () => {
      aOuvir = false;
      mic.setAttribute('aria-pressed', 'false');
      pintarBotao();
      definirEstado('idle');
    };
    rec.onend = () => {
      reconhecimento = null;
      aOuvir = false;
      mic.setAttribute('aria-pressed', 'false');
      pintarBotao();
      if (cancelarDitado) {
        cancelarDitado = false;
        definirEstado('idle');
        return;
      }
      const texto = campo.value.trim();
      if (texto) void enviar(texto);
      else definirEstado('idle');
    };
    aOuvir = true;
    mic.setAttribute('aria-pressed', 'true');
    pintarBotao();
    definirEstado('listen');
    try {
      rec.start();
    } catch {
      aOuvir = false;
      mic.setAttribute('aria-pressed', 'false');
      pintarBotao();
      definirEstado('idle');
    }
  }

  voz.addEventListener('click', () => {
    vozLigada = !vozLigada;
    localStorage.setItem(CHAVE_VOZ, vozLigada ? '1' : '0');
    pintarAjustes();
  });
  mic.addEventListener('click', ouvir);
  enviarBtn.addEventListener('click', () => {
    if (modoParar()) parar();
  });
  entrada.addEventListener('submit', (ev) => {
    ev.preventDefault();
    if (modoParar()) return;
    void enviar(campo.value);
  });
  campo.addEventListener('keydown', (ev) => {
    if (ev.key === 'Enter' && !ev.shiftKey) {
      ev.preventDefault();
      if (modoParar()) return;
      void enviar(campo.value);
    }
  });
  campo.addEventListener('input', pintarBotao);
  i18n.aoMudar(() => {
    for (const m of memoria) if (m.sistema) m.texto = i18n.t('boasVindas');
    for (const m of memoria) sincronizarMensagem(m);
    if (!localStorage.getItem(CHAVE_AVISO_MIC)) notaMic.textContent = '';
    else notaMic.textContent = i18n.t('nota_microfone');
    pintarAjustes();
    gaveta.redesenhar();
  });

  const RecGlobal = (window as unknown as { SpeechRecognition?: unknown; webkitSpeechRecognition?: unknown }).SpeechRecognition
    || (window as unknown as { webkitSpeechRecognition?: unknown }).webkitSpeechRecognition;
  if (!RecGlobal) mic.disabled = true;

  ligarViewport();
  pintarTudo();
  void alinharEpoch();
  window.setInterval(() => void alinharEpoch(), 8000);
  window.addEventListener('pointerdown', gesto, { once: true });

  function ligarViewport() {
    const vv = window.visualViewport;
    if (!vv) return;
    const aplicar = () => {
      document.documentElement.style.setProperty('--altura', `${vv.height}px`);
      document.documentElement.style.setProperty('--desvio', `${vv.offsetTop}px`);
      const focado = document.activeElement === campo;
      const encolheu = alturaCheia - vv.height > 120;
      if (focado && encolheu && !tecladoAberto) {
        tecladoAberto = true;
        gavetaAntesDoTeclado = gaveta.recolhida();
        gaveta.recolher(true);
        if (!temAluno()) compactar(false);
      } else if (tecladoAberto && (!focado || !encolheu)) {
        tecladoAberto = false;
        if (!recolhidaPeloAluno) gaveta.recolher(gavetaAntesDoTeclado);
        restaurarPalco();
        alturaCheia = vv.height;
      } else if (!focado && !tecladoAberto) alturaCheia = vv.height;
    };
    vv.addEventListener('resize', aplicar);
    vv.addEventListener('scroll', aplicar);
    campo.addEventListener('focus', aplicar);
    campo.addEventListener('blur', () => window.setTimeout(aplicar, 50));
    aplicar();
  }
}

function botaoIcone(classe: string, nome: NomeIcone) {
  const b = document.createElement('button');
  b.type = 'button';
  b.className = classe;
  b.append(icone(nome));
  return b;
}

function dividirFrases(texto: string) {
  const frases: { inicio: number; fim: number }[] = [];
  const re = /[^.!?…]+[.!?…]+|[^.!?…]+$/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(texto))) frases.push({ inicio: m.index, fim: m.index + m[0].length });
  if (!frases.length && texto) frases.push({ inicio: 0, fim: texto.length });
  return frases;
}

function envolver(raiz: HTMLElement, inicio: number, fim: number) {
  const alvos: { no: Text; de: number; ate: number }[] = [];
  let cursor = 0;
  const andar = (n: Node) => {
    if (n.nodeType === Node.TEXT_NODE) {
      const texto = n.textContent ?? '';
      const de = cursor;
      const ate = cursor + texto.length;
      if (ate > inicio && de < fim) alvos.push({ no: n as Text, de, ate });
      cursor += texto.length;
      return;
    }
    for (const filho of [...n.childNodes]) andar(filho);
  };
  andar(raiz);
  for (const alvo of alvos) {
    const localDe = Math.max(0, inicio - alvo.de);
    const localAte = Math.min(alvo.no.length, fim - alvo.de);
    if (localAte <= localDe) continue;
    const meio = alvo.no.splitText(localDe);
    meio.splitText(localAte - localDe);
    const span = document.createElement('span');
    span.className = 'frase-atual';
    meio.parentNode?.replaceChild(span, meio);
    span.append(meio);
  }
}

function lerMemoria(): Memoria[] {
  try {
    if (sessionStorage.getItem(MARCA_HISTORICO) !== '2') {
      sessionStorage.removeItem(CHAVE_CONVERSA);
      sessionStorage.setItem(MARCA_HISTORICO, '2');
      return [];
    }
    const bruto = JSON.parse(sessionStorage.getItem(CHAVE_CONVERSA) || '[]') as Memoria[];
    if (!Array.isArray(bruto)) return [];
    return bruto.filter((m) => (m.papel === 'aluno' || m.papel === 'maestro') && typeof m.texto === 'string').map((m, i) => ({
      ...m,
      id: typeof m.id === 'number' ? m.id : i + 1,
    }));
  } catch {
    return [];
  }
}

interface RecTipo {
  lang: string;
  interimResults: boolean;
  onresult: ((ev: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: (() => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}
