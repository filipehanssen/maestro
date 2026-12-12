import type { I18n } from '../i18n/index.js';
import { midiNaCasa } from '../tradutor/guitarra.js';
import { ePreta, frequencia } from '../tradutor/notas.js';
import type { EventoVisual, Funcao, NotaVisual, Pacote } from '../tradutor/tipos.js';
import { svgForma } from './formas.js';
import { icone } from './icones.js';
import { fraseSoa, nomeEscrito } from './nomes.js';
import { FUNCAO_COR, FUNCAO_COR_TEXTO } from './tokens.js';

type Instrumento = 'teclado' | 'guitarra';
export interface ToqueNota {
  instrumento: Instrumento;
  midi: number;
  freq: number;
  dur_ms: number;
  ref: { tecla: number } | { corda: number; casa: number };
}
const NOMES_MIDI = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
const MARCAS = new Set([3, 5, 7, 9, 12, 15, 17, 19, 21]);
const CALIBRES = [1, 1.3, 1.7, 2.2, 2.8, 3.6];

export function criarGaveta(raiz: HTMLElement, i18n: I18n) {
  let pacote: Pacote | null = null;
  let escolha: Instrumento = 'teclado';
  let vista = 1;
  let fechada = false;
  let ultimaFrase = '';
  const estreito = window.matchMedia('(max-width: 899px)');
  const aoInstrumento = new Set<(id: Instrumento) => void>();
  const aoFechar = new Set<(fechada: boolean) => void>();
  const aoTocar = new Set<(toque: ToqueNota) => void>();
  let arrastou = false;
  let origemX = 0;
  let origemY = 0;

  raiz.replaceChildren();
  const topo = el('div', 'gaveta-topo');
  const seletor = el('div', 'seletor');
  seletor.setAttribute('role', 'radiogroup');
  const miniLargo = el('div', 'minimapa minimapa-largo');
  const botao = document.createElement('button');
  botao.type = 'button';
  botao.className = 'recolher';
  botao.append(icone('chevron'));
  const faixa = el('div', 'faixa');
  const meta = el('p', 'faixa-meta');
  const notasFaixa = el('div', 'faixa-notas');
  const anuncio = el('div', 'sr');
  anuncio.setAttribute('aria-live', 'polite');
  anuncio.setAttribute('aria-atomic', 'true');
  const rolarEsq = document.createElement('button');
  rolarEsq.type = 'button';
  rolarEsq.className = 'rolar rolar-esq';
  rolarEsq.append(icone('chevron'));
  const rolarDir = document.createElement('button');
  rolarDir.type = 'button';
  rolarDir.className = 'rolar rolar-dir';
  rolarDir.append(icone('chevron'));
  faixa.append(meta, notasFaixa, anuncio, rolarEsq, rolarDir);
  const corpo = el('div', 'corpo');
  const miniEstreito = el('div', 'minimapa minimapa-estreito');
  topo.append(seletor, miniLargo, botao);
  raiz.append(topo, faixa, corpo, miniEstreito);
  vigiarArrasto(corpo);

  const opcoes: HTMLButtonElement[] = [];
  for (const [id, chave, ic] of [
    ['teclado', 'instrumento_teclado', 'teclado'],
    ['guitarra', 'instrumento_guitarra', 'guitarra'],
  ] as const) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'seletor-opcao';
    b.dataset.valor = id;
    b.setAttribute('role', 'radio');
    b.append(icone(ic), document.createTextNode(''));
    b.addEventListener('click', () => mudar(id));
    b.addEventListener('keydown', (ev) => {
      if (ev.key !== 'ArrowRight' && ev.key !== 'ArrowLeft') return;
      ev.preventDefault();
      mudar(id === 'teclado' ? 'guitarra' : 'teclado');
      seletor.querySelector<HTMLButtonElement>(`[data-valor="${escolha}"]`)?.focus();
    });
    opcoes.push(b);
    seletor.append(b);
  }
  botao.addEventListener('click', () => definirRecolhida(!fechada, true));

  function visiveis() {
    const pista = corpo.querySelector<HTMLElement>('.pista-rolavel');
    if (pista && pista.clientWidth > 0) return Math.max(1, Math.floor(pista.clientWidth / larguraCasa()));
    return estreito.matches ? 5 : 12;
  }

  function vigiarArrasto(pista: HTMLElement) {
    pista.addEventListener('pointerdown', (ev) => {
      origemX = ev.clientX;
      origemY = ev.clientY;
      arrastou = false;
    });
    pista.addEventListener('pointermove', (ev) => {
      if (Math.hypot(ev.clientX - origemX, ev.clientY - origemY) > 8) arrastou = true;
    });
  }

  function nomeMidi(midi: number) {
    const oitava = Math.floor(midi / 12) - 1;
    return `${NOMES_MIDI[((midi % 12) + 12) % 12]}${oitava}`;
  }

  function emitir(toque: ToqueNota) {
    if (arrastou) return;
    for (const fn of aoTocar) fn(toque);
  }

  function larguraCasa() {
    const g = corpo.querySelector<HTMLElement>('.guitarra');
    const lido = g ? Number.parseFloat(getComputedStyle(g).getPropertyValue('--casa')) : NaN;
    if (Number.isFinite(lido) && lido > 0) return lido;
    return estreito.matches ? 52 : 72;
  }

  function scrollParaCasa(casa: number, suave: boolean) {
    const pista = corpo.querySelector<HTMLElement>('.pista-rolavel');
    if (!pista) return;
    const esquerda = Math.max(0, (Math.max(1, casa) - 1) * larguraCasa());
    const reduzido = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    pista.scrollTo({ left: esquerda, behavior: suave && !reduzido ? 'smooth' : 'auto' });
  }

  function sincronizarMiniatura(alvo: HTMLElement) {
    const total = alvo.scrollWidth;
    const vista = alvo.clientWidth;
    if (total <= 0 || vista <= 0) return;
    const left = (alvo.scrollLeft / total) * 100;
    const width = Math.min(100 - left, Math.max(6, (vista / total) * 100));
    for (const caixa of [miniLargo, miniEstreito]) {
      const marca = caixa.querySelector<HTMLElement>('.janela-mini');
      if (!marca) continue;
      marca.style.left = `${left}%`;
      marca.style.width = `${width}%`;
    }
  }

  function aplicarJanelaMini(inicio: number, fim: number) {
    const largura = Math.max(1, fim - inicio + 1);
    for (const [caixa, movel] of [[miniLargo, false], [miniEstreito, true]] as const) {
      const marca = caixa.querySelector<HTMLElement>('.janela-mini');
      if (!marca) continue;
      marca.style.left = `${((inicio - 1) / 22) * 100}%`;
      marca.style.width = `${(largura / 22) * 100}%`;
      if (!movel) continue;
      const balao = marca.querySelector<HTMLElement>('.balao-casas');
      if (!balao) continue;
      balao.textContent = i18n.t('minimapa_casas', { de: String(inicio), a: String(fim) });
      balao.style.left = '50%';
    }
    requestAnimationFrame(separarCasas);
  }

  function contentorRolavel() {
    return corpo.querySelector<HTMLElement>('.pista-rolavel') ?? corpo;
  }

  function actualizarRolar() {
    const alvo = contentorRolavel();
    const max = Math.max(0, alvo.scrollWidth - alvo.clientWidth);
    rolarEsq.disabled = alvo.scrollLeft <= 1;
    rolarDir.disabled = alvo.scrollLeft >= max - 1;
    rolarEsq.setAttribute('aria-label', i18n.t('rolar_esquerda'));
    rolarDir.setAttribute('aria-label', i18n.t('rolar_direita'));
  }

  function rolar(direcao: number) {
    const alvo = contentorRolavel();
    const reduzido = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    alvo.scrollBy({ left: direcao * Math.max(48, alvo.clientWidth * 0.75), behavior: reduzido ? 'auto' : 'smooth' });
  }

  rolarEsq.addEventListener('click', () => rolar(-1));
  rolarDir.addEventListener('click', () => rolar(1));
  corpo.addEventListener('scroll', () => {
    actualizarRolar();
    if (!corpo.querySelector('.pista-rolavel')) sincronizarMiniatura(corpo);
  }, { passive: true });
  window.addEventListener('resize', () => {
    sincronizarMiniatura(contentorRolavel());
    actualizarRolar();
  });

  function pintarSeletor() {
    seletor.setAttribute('aria-label', i18n.t('instrumento_grupo'));
    botao.setAttribute('aria-label', i18n.t(fechada ? 'gaveta_mostrar' : 'gaveta_recolher'));
    botao.setAttribute('aria-expanded', fechada ? 'false' : 'true');
    for (const b of opcoes) {
      const id = b.dataset.valor as Instrumento;
      const ativo = id === escolha;
      b.setAttribute('aria-checked', ativo ? 'true' : 'false');
      b.tabIndex = ativo ? 0 : -1;
      const texto = i18n.t(id === 'teclado' ? 'instrumento_teclado' : 'instrumento_guitarra');
      const no = b.childNodes[1];
      if (no) no.textContent = texto;
    }
  }

  function mudar(id: Instrumento) {
    if (id === escolha && !pacote) return;
    pacote = null;
    escolha = id;
    desenharBase();
    for (const fn of aoInstrumento) fn(id);
  }

  function definirRecolhida(valor: boolean, manual: boolean) {
    fechada = valor;
    raiz.classList.toggle('recolhida', valor);
    pintarSeletor();
    if (manual) for (const fn of aoFechar) fn(valor);
  }

  function desenharBase() {
    pintarSeletor();
    meta.textContent = '';
    notasFaixa.replaceChildren();
    ultimaFrase = '';
    raiz.style.setProperty('--visiveis', String(visiveis()));
    if (pacote?.visual.tipo === 'teclado') {
      const j = pacote.visual.minimapa.janela;
      desenharTeclado(j.tecla_inicio, j.tecla_fim);
    } else if (pacote?.visual.tipo === 'guitarra') {
      vista = pacote.visual.minimapa.janela.casa_inicio;
      desenharGuitarra(pacote.visual.minimapa.janela.mostrar_corda_solta);
    } else if (escolha === 'guitarra') {
      vista = 1;
      desenharGuitarra(true);
    } else desenharTeclado(40, 63);
    anunciarAria([]);
    requestAnimationFrame(actualizarRolar);
  }

  function desenharTeclado(inicio: number, fim: number) {
    corpo.replaceChildren();
    const palco = el('div', 'leito-teclas');
    const teclas = el('div', 'teclas');
    palco.setAttribute('role', 'group');
    const lista: { t: number; preta: boolean }[] = [];
    for (let t = 1; t <= 88; t++) lista.push({ t, preta: ePreta(t + 20) });
    const brancas = lista.filter((t) => !t.preta);
    const centros = new Map<number, number>();
    brancas.forEach((b, i) => {
      const tecla = botaoTecla(b.t, 'tecla branca');
      teclas.append(tecla);
      centros.set(b.t, (i + 0.5) / brancas.length);
    });
    lista.filter((t) => t.preta).forEach((p) => {
      const idx = brancas.filter((b) => b.t < p.t).length;
      const tecla = botaoTecla(p.t, 'tecla preta');
      const largura = 62 / brancas.length;
      tecla.style.width = `${largura}%`;
      tecla.style.left = `${(idx * 100) / brancas.length - largura / 2}%`;
      teclas.append(tecla);
      centros.set(p.t, idx / brancas.length);
    });
    teclas.dataset.centros = JSON.stringify([...centros.entries()]);
    teclas.style.setProperty('--brancas', String(brancas.length));
    palco.append(teclas);
    corpo.append(palco);
    desenharMinimapaTeclado(inicio, fim);
    requestAnimationFrame(() => {
      revelarTecla(inicio);
      sincronizarMiniatura(corpo);
    });
  }

  function botaoTecla(numero: number, classe: string) {
    const tecla = document.createElement('button');
    tecla.type = 'button';
    tecla.className = classe;
    tecla.tabIndex = -1;
    tecla.dataset.tecla = String(numero);
    const midi = numero + 20;
    tecla.setAttribute('aria-label', nomeMidi(midi));
    tecla.addEventListener('click', () => {
      emitir({ instrumento: 'teclado', midi, freq: frequencia(midi), dur_ms: 900, ref: { tecla: numero } });
      tecla.classList.add('tocada');
      window.setTimeout(() => tecla.classList.remove('tocada'), 220);
    });
    return tecla;
  }

  function revelarTecla(numero: number) {
    const no = corpo.querySelector<HTMLElement>(`[data-tecla="${numero}"]`);
    if (!no) return;
    const esquerda = no.getBoundingClientRect().left - corpo.getBoundingClientRect().left + corpo.scrollLeft - 8;
    corpo.scrollLeft = Math.max(0, esquerda);
  }

  function desenharMinimapaTeclado(inicio: number, fim: number) {
    for (const caixa of [miniLargo, miniEstreito]) {
      caixa.replaceChildren();
      caixa.setAttribute('aria-label', i18n.t('minimapa_teclado'));
      const barra = el('div', 'barra-mini');
      for (let t = 1; t <= 88; t++) {
        const i = document.createElement('i');
        i.className = ePreta(t + 20) ? 'mini preta' : 'mini branca';
        barra.append(i);
      }
      const janela = el('span', 'janela-mini');
      janela.style.left = `${((inicio - 1) / 88) * 100}%`;
      janela.style.width = `${((fim - inicio + 1) / 88) * 100}%`;
      barra.append(janela);
      const rotulos = el('div', 'rotulos-mini');
      const marcas = rotulosTeclado();
      for (const marca of marcas) {
        const s = document.createElement('span');
        s.className = 'rotulo-mini' + (marca.central ? ' central' : '');
        s.dataset.rotulo = marca.id;
        s.style.left = `${marca.x}%`;
        s.textContent = marca.texto;
        rotulos.append(s);
      }
      caixa.append(barra, rotulos);
    }
    requestAnimationFrame(separarRotulos);
  }

  function rotulosTeclado() {
    const brancas: number[] = [];
    for (let t = 1; t <= 88; t++) if (!ePreta(t + 20)) brancas.push(t);
    const querer = [
      { id: 'A0', tecla: 1, texto: i18n.idioma === 'en' ? 'A0' : 'Lá0', central: false },
      ...[1, 2, 3, 4, 5, 6, 7, 8].map((oitava) => {
        const tecla = oitava === 8 ? 88 : 4 + (oitava - 1) * 12;
        return {
          id: `C${oitava}`,
          tecla,
          texto: i18n.idioma === 'en' ? `C${oitava}` : `Dó${oitava}`,
          central: oitava === 4,
        };
      }),
    ];
    return querer.map((m) => {
      const i = brancas.indexOf(m.tecla);
      return { ...m, x: ((i + 0.5) / brancas.length) * 100 };
    });
  }

  function separarRotulos() {
    for (const caixa of [miniLargo, miniEstreito]) {
      const a0 = caixa.querySelector<HTMLElement>('[data-rotulo="A0"]');
      const c1 = caixa.querySelector<HTMLElement>('[data-rotulo="C1"]');
      if (!a0 || !c1) continue;
      if (a0.getBoundingClientRect().right > c1.getBoundingClientRect().left - 2) a0.remove();
    }
  }

  function desenharGuitarra(mostrarSolta: boolean) {
    corpo.replaceChildren();
    raiz.style.setProperty('--visiveis', String(visiveis()));
    const grelha = el('div', 'guitarra');
    grelha.setAttribute('role', 'group');
    const nomes = el('div', 'nomes-cordas');
    for (let c = 1; c <= 6; c++) {
      const s = document.createElement('span');
      s.textContent = `${c} ${i18n.t(`corda.${c}`)}`;
      nomes.append(s);
    }
    const pista = el('div', 'pista-rolavel');
    const miolo = el('div', 'miolo-guitarra');
    const faixa = el('div', 'faixa-corda');
    const trilho = el('div', 'trilho');
    trilho.append(el('div', 'pestana-barra'));
    for (let casa = 1; casa <= 22; casa++) {
      const traste = el('div', 'traste');
      traste.style.gridColumn = String(casa);
      traste.style.gridRow = '1 / -1';
      trilho.append(traste);
      if (MARCAS.has(casa)) {
        const marca = el('div', 'marca-casa' + (casa === 12 ? ' dupla' : ''));
        marca.style.gridColumn = String(casa);
        marca.style.gridRow = '3 / 5';
        trilho.append(marca);
      }
    }
    for (let c = 1; c <= 6; c++) {
      const fio = el('div', 'fio' + (c >= 4 ? ' entorchada' : ''));
      fio.dataset.corda = String(c);
      fio.style.gridRow = String(c);
      fio.style.setProperty('--calibre', `${CALIBRES[c - 1]}px`);
      trilho.append(fio);
      for (let casa = 1; casa <= 22; casa++) {
        const toque = botaoCasa(c, casa);
        toque.style.gridColumn = String(casa);
        toque.style.gridRow = String(c);
        trilho.append(toque);
      }
    }
    if (mostrarSolta) {
      const solta = el('div', 'coluna-solta');
      for (let c = 1; c <= 6; c++) solta.append(botaoCasa(c, 0));
      faixa.append(solta);
    }
    faixa.append(trilho);
    const nums = el('div', 'nums-alinhados');
    if (mostrarSolta) nums.append(el('span', 'spacer-solta'));
    for (let casa = 1; casa <= 22; casa++) {
      const s = document.createElement('span');
      s.className = 'num-casa';
      s.textContent = String(casa);
      nums.append(s);
    }
    miolo.append(faixa, nums);
    pista.append(miolo);
    vigiarArrasto(pista);
    let casaVista = vista;
    pista.addEventListener('scroll', () => {
      const casa = Math.min(22, Math.max(1, Math.round(pista.scrollLeft / larguraCasa()) + 1));
      if (casa !== casaVista) {
        casaVista = casa;
        vista = casa;
        aplicarJanelaMini(casa, Math.min(22, casa + visiveis() - 1));
      }
      sincronizarMiniatura(pista);
      actualizarRolar();
    }, { passive: true });
    grelha.append(nomes, pista);
    corpo.append(grelha);
    desenharMinimapaGuitarra();
    const casaInicial = vista;
    requestAnimationFrame(() => {
      scrollParaCasa(casaInicial, false);
      sincronizarMiniatura(pista);
    });
  }

  function botaoCasa(corda: number, casa: number) {
    const botao = document.createElement('button');
    botao.type = 'button';
    botao.className = 'toque';
    botao.tabIndex = -1;
    botao.dataset.corda = String(corda);
    botao.dataset.casa = String(casa);
    const midi = midiNaCasa(corda, casa);
    botao.setAttribute('aria-label', nomeMidi(midi));
    botao.addEventListener('click', () => {
      emitir({ instrumento: 'guitarra', midi, freq: frequencia(midi), dur_ms: 1400, ref: { corda, casa } });
      botao.classList.add('tocada');
      window.setTimeout(() => botao.classList.remove('tocada'), 280);
    });
    return botao;
  }

  function desenharMinimapaGuitarra() {
    const janela = pacote?.visual.tipo === 'guitarra'
      ? pacote.visual.minimapa.janela
      : { casa_inicio: vista, casa_fim: Math.min(22, vista + visiveis() - 1), posicao: vista };
    for (const [caixa, movel] of [[miniLargo, false], [miniEstreito, true]] as const) {
      caixa.replaceChildren();
      caixa.setAttribute('aria-label', i18n.t('minimapa_guitarra'));
      const barra = el('div', 'barra-mini guitarra');
      for (let casa = 1; casa <= 22; casa++) barra.append(el('i', 'casa-mini'));
      const marca = el('span', 'janela-mini');
      const largura = Math.max(1, janela.casa_fim - janela.casa_inicio + 1);
      marca.style.left = `${((janela.casa_inicio - 1) / 22) * 100}%`;
      marca.style.width = `${(largura / 22) * 100}%`;
      if (movel) {
        const balao = el('span', 'balao-casas');
        balao.textContent = i18n.t('minimapa_casas', { de: String(janela.casa_inicio), a: String(janela.casa_fim) });
        balao.style.left = '50%';
        marca.append(balao);
      }
      barra.append(marca);
      caixa.append(barra);
    }
    aplicarJanelaMini(janela.casa_inicio, janela.casa_fim);
  }

  function separarCasas() {
    const barra = miniEstreito.querySelector('.barra-mini');
    const balao = miniEstreito.querySelector<HTMLElement>('.balao-casas');
    if (!barra || !balao) return;
    balao.style.transform = 'translateX(-50%)';
    const bb = balao.getBoundingClientRect();
    const pb = barra.getBoundingClientRect();
    if (bb.left < pb.left) balao.style.transform = `translateX(calc(-50% + ${Math.ceil(pb.left - bb.left)}px))`;
    else if (bb.right > pb.right) balao.style.transform = `translateX(calc(-50% - ${Math.ceil(bb.right - pb.right)}px))`;
  }

  function acender(evento: EventoVisual | null) {
    if (!evento) {
      corpo.querySelectorAll('.acesa').forEach((n) => limparTecla(n as HTMLElement));
      corpo.querySelectorAll('.ponto').forEach((n) => n.remove());
      corpo.querySelectorAll('.fio.acesa').forEach((n) => n.classList.remove('acesa'));
      meta.textContent = '';
      notasFaixa.replaceChildren();
      anunciarAria([]);
      return;
    }
    const titulo = pacote?.titulo ?? '';
    const rotulo = evento.rotulo ?? '';
    meta.textContent = [titulo, rotulo].filter(Boolean).join('  ');
    if ((pacote?.instrumento ?? escolha) === 'guitarra') acenderGuitarra(evento.notas);
    else acenderTeclado(evento.notas);
    porChips(evento.notas);
    anunciar(evento.notas);
    anunciarAria(evento.notas);
  }

  function acenderTeclado(notas: NotaVisual[]) {
    corpo.querySelectorAll('.tecla').forEach((n) => limparTecla(n as HTMLElement));
    for (const n of notas) {
      const tecla = corpo.querySelector<HTMLElement>(`[data-tecla="${n.tecla}"]`);
      if (!tecla) continue;
      pintarFuncao(tecla, n.funcao);
      tecla.classList.add('acesa');
      const disco = el('span', 'disco');
      disco.append(svgForma(n.funcao));
      tecla.append(disco);
    }
  }

  function limparTecla(tecla: HTMLElement) {
    tecla.classList.remove('acesa');
    tecla.style.removeProperty('--cor');
    tecla.style.removeProperty('--rgb');
    tecla.querySelector('.disco')?.remove();
  }

  function acenderGuitarra(notas: NotaVisual[]) {
    const mostrarSolta = pacote?.visual.tipo === 'guitarra' ? pacote.visual.minimapa.janela.mostrar_corda_solta : true;
    const proxima = enquadrar(notas.map((n) => n.casa ?? 0));
    if (!corpo.querySelector('.trilho') || Boolean(corpo.querySelector('.coluna-solta')) !== mostrarSolta) {
      vista = proxima;
      desenharGuitarra(mostrarSolta);
    } else if (proxima !== vista) {
      vista = proxima;
      scrollParaCasa(vista, true);
    }
    corpo.querySelectorAll('.ponto').forEach((n) => n.remove());
    corpo.querySelectorAll('.fio').forEach((n) => {
      n.classList.remove('acesa');
      (n as HTMLElement).style.removeProperty('--cor');
    });
    const trilho = corpo.querySelector('.trilho');
    const solta = corpo.querySelector('.coluna-solta');
    for (const n of notas) {
      if (n.corda == null || n.casa == null || !trilho) continue;
      const disco = el('span', 'disco');
      disco.append(svgForma(n.funcao));
      const ponto = el('span', 'ponto');
      pintarFuncao(ponto, n.funcao);
      ponto.append(disco);
      const fio = trilho.querySelector<HTMLElement>(`.fio[data-corda="${n.corda}"]`);
      if (fio) {
        fio.classList.add('acesa');
        fio.style.setProperty('--cor', FUNCAO_COR[n.funcao]);
        fio.style.setProperty('--ate', n.casa === 0 ? '100%' : `${(n.casa / 22) * 100}%`);
      }
      if (n.casa === 0 && solta) {
        ponto.style.position = 'absolute';
        ponto.style.top = `${((n.corda - 0.5) / 6) * 100}%`;
        ponto.style.left = '50%';
        ponto.style.translate = '-50% -50%';
        solta.append(ponto);
      } else {
        ponto.style.gridColumn = String(n.casa);
        ponto.style.gridRow = String(n.corda);
        trilho.append(ponto);
      }
    }
  }

  function enquadrar(casas: number[]) {
    const n = visiveis();
    const premidas = casas.filter((c) => c > 0);
    if (!premidas.length) return vista;
    const min = Math.min(...premidas);
    const max = Math.max(...premidas);
    if (min >= vista && max <= vista + n - 1) return vista;
    let nova = min;
    if (max - nova + 1 > n) nova = max - n + 1;
    return Math.max(1, Math.min(nova, 23 - n));
  }

  function porChips(notas: NotaVisual[]) {
    notasFaixa.replaceChildren();
    const grupos = new Map<string, NotaVisual[]>();
    for (const n of notas) {
      const chave = n.tecla != null ? `t${n.tecla}` : `c${n.corda}:${n.casa}`;
      const lista = grupos.get(chave) ?? [];
      lista.push(n);
      grupos.set(chave, lista);
    }
    for (const lista of grupos.values()) {
      const chip = el('span', 'chip-nota');
      pintarFuncao(chip, lista[0].funcao);
      chip.append(svgForma(lista[0].funcao));
      const nomes = lista.map((n) => nomeEscrito(n.escrita, i18n.t)).join(' · ');
      chip.append(document.createTextNode(nomes));
      const soa = fraseSoa(lista.find((n) => n.soa_como)?.soa_como ?? null, i18n.t);
      if (soa) {
        const pequeno = el('small', 'soa');
        pequeno.textContent = soa;
        chip.append(pequeno);
      }
      chip.style.position = 'absolute';
      const x = posicaoNota(lista[0]);
      chip.style.left = x;
      chip.style.top = '8px';
      chip.style.transform = 'translateX(-50%)';
      notasFaixa.append(chip);
    }
  }

  function posicaoNota(n: NotaVisual): string {
    if (n.tecla != null) {
      const centros = new Map<number, number>(JSON.parse(corpo.querySelector<HTMLElement>('.teclas')?.dataset.centros || '[]'));
      const frac = centros.get(n.tecla) ?? 0.5;
      return `${frac * 100}%`;
    }
    if (n.casa == null || n.casa === 0) return '8%';
    const nVis = visiveis();
    const frac = (n.casa - vista + 0.5) / nVis;
    return `${Math.min(96, Math.max(4, frac * 100))}%`;
  }

  function anunciar(notas: NotaVisual[]) {
    const partes = notas.map((n) => {
      const nome = nomeEscrito(n.escrita, i18n.t);
      const soa = fraseSoa(n.soa_como, i18n.t);
      return soa ? `${nome}, ${soa}` : nome;
    });
    const frase = partes.join(', ');
    if (!frase || frase === ultimaFrase) return;
    ultimaFrase = frase;
    anuncio.textContent = frase;
  }

  function anunciarAria(notas: NotaVisual[]) {
    const palco = corpo.querySelector<HTMLElement>('[role="group"]');
    if (!palco) return;
    const guitarra = (pacote?.instrumento ?? escolha) === 'guitarra';
    if (!notas.length) {
      palco.setAttribute('aria-label', i18n.t(guitarra ? 'instrumento_aria_guitarra_vazio' : 'instrumento_aria_teclado_vazio'));
      return;
    }
    const nomes = notas.map((n) => nomeEscrito(n.escrita, i18n.t));
    const texto = nomes.length === 1 ? nomes[0] : `${nomes.slice(0, -1).join(', ')} ${i18n.idioma === 'en' ? 'and' : 'e'} ${nomes[nomes.length - 1]}`;
    palco.setAttribute('aria-label', i18n.t(guitarra ? 'instrumento_aria_guitarra' : 'instrumento_aria_teclado', { notas: texto }));
  }

  function mostrar(novo: Pacote | null) {
    pacote = novo;
    if (novo?.instrumento === 'teclado' || novo?.instrumento === 'guitarra') escolha = novo.instrumento;
    desenharBase();
  }

  function definirInstrumento(id: Instrumento) {
    if (escolha === id && pacote?.instrumento === id) return;
    pacote = null;
    escolha = id;
    desenharBase();
  }

  estreito.addEventListener('change', () => desenharBase());
  i18n.aoMudar(() => desenharBase());
  desenharBase();

  return {
    mostrar,
    acender,
    definirInstrumento,
    instrumento: () => escolha,
    recolher: (valor: boolean) => definirRecolhida(valor, false),
    recolhida: () => fechada,
    aoMudarInstrumento: (fn: (id: Instrumento) => void) => aoInstrumento.add(fn),
    aoRecolher: (fn: (fechada: boolean) => void) => aoFechar.add(fn),
    aoTocar: (fn: (toque: ToqueNota) => void) => aoTocar.add(fn),
    redesenhar: desenharBase,
  };
}

function pintarFuncao(el: HTMLElement, funcao: Funcao) {
  el.style.setProperty('--cor', FUNCAO_COR[funcao]);
  el.style.setProperty('--rgb', FUNCAO_COR[funcao].replace('#', '').match(/../g)?.map((h) => parseInt(h, 16)).join(',') ?? '238,241,255');
  el.style.color = FUNCAO_COR_TEXTO[funcao];
  el.dataset.funcao = funcao;
}

function el(tag: string, classe: string) {
  const n = document.createElement(tag);
  n.className = classe;
  return n;
}
