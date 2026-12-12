const estado = {
  perfil: null, material: true, remoto: false, remotoRascunho: false, reposicaoEm: null,
  versaoBase: 0, draft: null, saved: null, fabrica: null, undo: [], anterior: null,
  status: 'sincronizado', msg: '', erroTexto: '', savedAt: '', view: 'mapa', sel: null,
  sim: { open: false, q: 'Como toco o acorde de Dó maior?', done: false },
  ai: {}, repSel: 0, repFilter: 'todos', repQuery: '', prevQ: 'Como toco o acorde de Dó maior?',
  hist: false, histFilter: 'all', versoes: [], dlg: null, aGuardar: false, tons: 0, typing: null, nome: '',
  foco: null, repAberto: false
};
const VISTAS = ['mapa', 'comportamento', 'repertorio', 'avancado', 'lixeira'];
function vistaDe(hash) {
  if (hash === 'contexto' || hash === 'capacidade') return 'comportamento';
  return VISTAS.indexOf(hash) >= 0 ? hash : 'mapa';
}
function clone(o) { return JSON.parse(JSON.stringify(o)); }
function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]; }); }
function ic(n, c) { return '<svg class="ic' + (c ? ' ' + c : '') + '" aria-hidden="true" focusable="false"><use href="#i-' + n + '"></use></svg>'; }
function getP(o, p) { return p.split('.').reduce(function (a, k) { return a == null ? a : a[k]; }, o); }
function setP(o, p, v) { var ks = p.split('.'); var t = o; for (var i = 0; i < ks.length - 1; i++) t = t[ks[i]]; t[ks[ks.length - 1]] = v; }
function $(s) { return document.querySelector(s); }
function horaIso(iso) {
  const d = iso ? new Date(iso) : new Date();
  return new Intl.DateTimeFormat(idioma === 'en' ? 'en-GB' : 'pt-PT', { timeZone: 'Europe/Lisbon', hour: '2-digit', minute: '2-digit' }).format(d);
}
function dataCurta(iso) {
  if (!iso) return u('sem_data');
  return new Intl.DateTimeFormat(idioma === 'en' ? 'en-GB' : 'pt-PT', { timeZone: 'Europe/Lisbon', day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }).format(new Date(iso));
}
function vivo(msg) { const n = document.getElementById('live'); n.textContent = ''; n.textContent = msg; }
function chaveRascunho() { return 'maestro-admin-rascunho:' + (estado.perfil || ''); }
function chaveAnterior() { return 'maestro-admin-anterior:' + (estado.perfil || ''); }
function guardarLocal() {
  if (!estado.perfil || !estado.draft) return;
  if (estado.status !== 'pendente' && estado.status !== 'erro') { limparLocal(); return; }
  localStorage.setItem(chaveRascunho(), JSON.stringify({ versaoBase: estado.versaoBase, draft: estado.draft, undo: estado.undo.slice(-20), remotoRascunho: estado.remotoRascunho, sujo: true }));
}
function limparLocal() { localStorage.removeItem(chaveRascunho()); }
const SEC = { comportamento: 'sec_comp', contexto: 'sec_ctx', repertorio: 'sec_rep', avancado: 'sec_adv', trash: 'sec_lixo' };
function changed() {
  if (!estado.draft || !estado.saved) return [];
  const r = [];
  if (estado.draft.comportamento !== estado.saved.comportamento) r.push('comportamento');
  ['repertorio', 'avancado'].forEach(function (k) {
    if (JSON.stringify(estado.draft[k]) !== JSON.stringify(estado.saved[k])) r.push(k);
  });
  if (JSON.stringify(estado.draft.trash) !== JSON.stringify(estado.saved.trash)) r.push('trash');
  if (estado.remotoRascunho !== estado.remoto && r.indexOf('avancado') < 0) r.push('avancado');
  return r;
}
function pending() { return changed().length > 0; }
function nomesSec() { return changed().map(function (k) { return u(SEC[k]); }).join(', '); }

const NOTAS = ['Dó', 'Ré', 'Mi', 'Fá', 'Sol', 'Lá', 'Si'], SEMI = [0, 2, 4, 5, 7, 9, 11], LETRA = ['C', 'D', 'E', 'F', 'G', 'A', 'B'];
const CROM_PT = ['Dó', 'Dó#', 'Ré', 'Mi♭', 'Mi', 'Fá', 'Fá#', 'Sol', 'Sol#', 'Lá', 'Si♭', 'Si'], CROM_EN = ['C', 'C#', 'D', 'E♭', 'E', 'F', 'F#', 'G', 'G#', 'A', 'B♭', 'B'];
function parseQ(q) {
  var m = /(?:^|[\s(])(dó|do|ré|re|mi|fá|fa|sol|lá|la|si)(?=[\s?.,!)]|$)\s*(maior|menor)?/i.exec(q || '');
  var i = 0, menor = false;
  if (m) { var r = m[1].toLowerCase().replace('ó', 'o').replace('é', 'e').replace('á', 'a'); i = ['do', 're', 'mi', 'fa', 'sol', 'la', 'si'].indexOf(r); menor = /menor/i.test(m[2] || ''); }
  if (i < 0) i = 0;
  var root = SEMI[i];
  return { i: i, menor: menor, semis: [root, root + (menor ? 3 : 4), root + 7], nome: NOTAS[i] + (menor ? ' menor' : ' maior'), shape: LETRA[i] + (menor ? 'm' : '') };
}
function nomesNotas(semis, sist) { var t = sist === 'c-d-e' ? CROM_EN : CROM_PT; return semis.map(function (s) { return t[((s % 12) + 12) % 12]; }); }
function kbd(semis, w, h, label) {
  var W = 14, kw = w / W, lit = {};
  (semis || []).forEach(function (s) { lit[((s % 12) + 12) % 12] = 1; });
  var s = '<svg class="kbd" viewBox="0 0 ' + w + ' ' + h + '" width="' + w + '" height="' + h + '" role="img" aria-label="' + esc(label || u('teclado')) + '"><rect width="' + w + '" height="' + h + '" rx="7" fill="#14172B"/>';
  var ws = [0, 2, 4, 5, 7, 9, 11];
  for (var k = 0; k < W; k++) { var se = ws[k % 7], on = lit[se]; s += '<rect x="' + (k * kw + 1.5) + '" y="5" width="' + (kw - 3) + '" height="' + (h - 10) + '" rx="2.5" fill="' + (on ? '#AFC0FF' : '#FFFFFF') + '"' + (on ? ' class="on"' : '') + '/>'; }
  var ba = [0, 1, 3, 4, 5], bs = [1, 3, 6, 8, 10];
  for (var j = 0; j < 5; j++) { var k2 = ba[j], on2 = lit[bs[j]]; s += '<rect x="' + ((k2 + 1) * kw - kw * 0.31) + '" y="5" width="' + (kw * 0.62) + '" height="' + ((h - 10) * 0.6) + '" rx="2" fill="' + (on2 ? '#4F6BE8' : '#0B0D1C') + '"/>'; }
  return s + '</svg>';
}
var SHAPES = { C: [-1, 3, 2, 0, 1, 0], D: [-1, -1, 0, 2, 3, 2], E: [0, 2, 2, 1, 0, 0], F: [1, 3, 3, 2, 1, 1], G: [3, 2, 0, 0, 0, 3], A: [-1, 0, 2, 2, 2, 0], Am: [-1, 0, 2, 2, 1, 0], Em: [0, 2, 2, 0, 0, 0], Dm: [-1, -1, 0, 2, 3, 1], Cm: [-1, 3, 5, 5, 4, 3], Gm: [3, 5, 5, 3, 3, 3], Fm: [1, 3, 3, 1, 1, 1], Bm: [-1, 2, 4, 4, 3, 2], B: [-1, 2, 4, 4, 4, 2] };
function gtr(shape, w, h, on, label) {
  var sh = on ? SHAPES[shape] || SHAPES.C : null, nut = 16, fw = (w - nut - 6) / 5, top = 9, sp = (h - 18) / 5;
  var s = '<svg viewBox="0 0 ' + w + ' ' + h + '" width="' + w + '" height="' + h + '" role="img" aria-label="' + esc(label || u('guitarra')) + '"><rect width="' + w + '" height="' + h + '" rx="7" fill="#20170F"/>';
  s += '<rect x="' + (nut - 3) + '" y="' + (top - 3) + '" width="4" height="' + (h - 2 * top + 6) + '" fill="#E9DCC5"/>';
  for (var f = 1; f <= 5; f++) s += '<line x1="' + (nut + f * fw) + '" y1="' + (top - 2) + '" x2="' + (nut + f * fw) + '" y2="' + (h - top + 2) + '" stroke="#8C7A62" stroke-width="1.4"/>';
  for (var c = 0; c < 6; c++) s += '<line x1="' + nut + '" y1="' + (top + c * sp) + '" x2="' + (w - 4) + '" y2="' + (top + c * sp) + '" stroke="#D8CCB8" stroke-width="' + (0.8 + c * 0.25) + '"/>';
  if (sh) for (var st = 0; st < 6; st++) { var fr = sh[st], y = top + (5 - st) * sp; if (fr > 0) s += '<circle cx="' + (nut + (fr - 0.5) * fw) + '" cy="' + y + '" r="5.2" fill="#AFC0FF"/>'; else if (fr === 0) s += '<circle cx="' + (nut - 9) + '" cy="' + y + '" r="3.4" fill="none" stroke="#AFC0FF" stroke-width="1.6"/>'; }
  return s + '</svg>';
}
function orb() { return '<svg class="orb" viewBox="0 0 66 66" aria-hidden="true"><defs><radialGradient id="og" cx="50%" cy="45%" r="55%"><stop offset="0" stop-color="#FFFFFF"/><stop offset=".35" stop-color="#AFC0FF"/><stop offset=".75" stop-color="#4F6BE8"/><stop offset="1" stop-color="#4F6BE8" stop-opacity="0"/></radialGradient></defs><circle cx="33" cy="33" r="32" fill="url(#og)"/><circle cx="25" cy="27" r="2" fill="#fff"/><circle cx="40" cy="36" r="1.6" fill="#fff"/></svg>'; }

function fid(p) { return 'f-' + p.replace(/\./g, '-'); }
function hintH(id, h) { return h ? '<p class="hint" id="' + id + '-h">' + ic('info') + '<span>' + h + '</span></p>' : ''; }
function fArea(path, label, ph, hint, rows) {
  var id = fid(path);
  return '<div class="field"><label for="' + id + '">' + label + '</label><textarea id="' + id + '" data-bind="' + path + '" rows="' + (rows || 3) + '" placeholder="' + esc(ph) + '"' + (hint ? ' aria-describedby="' + id + '-h"' : '') + '>' + esc(getP(estado.draft, path)) + '</textarea>' + hintH(id, hint) + '</div>';
}
function fInput(path, label, ph) {
  var id = fid(path);
  return '<div class="field"><label for="' + id + '">' + label + '</label><input id="' + id + '" data-bind="' + path + '" value="' + esc(getP(estado.draft, path)) + '" placeholder="' + esc(ph) + '"></div>';
}
function fList(path, label, ph, tipo) {
  var arr = getP(estado.draft, path), id = fid(path);
  var h = '<fieldset class="field"><legend>' + label + '<span class="count">' + arr.length + '</span></legend><ol class="rules">';
  arr.forEach(function (t, i) {
    var iid = id + '-' + i;
    h += '<li class="rule"><span class="num" aria-hidden="true">' + (i + 1) + '</span><label class="sr" for="' + iid + '">' + tipo + ' ' + (i + 1) + '</label><textarea id="' + iid + '" class="auto" rows="1" data-bind="' + path + '.' + i + '" placeholder="' + esc(u('escreva')) + '">' + esc(t) + '</textarea>' +
      '<button class="icon-btn" data-act="up" data-path="' + path + '" data-i="' + i + '" aria-label="' + esc(u('subir')) + ' ' + (i + 1) + '">' + ic('up') + '</button>' +
      '<button class="icon-btn" data-act="down" data-path="' + path + '" data-i="' + i + '" aria-label="' + esc(u('descer')) + ' ' + (i + 1) + '">' + ic('down') + '</button>' +
      '<button class="icon-btn del" data-act="del" data-path="' + path + '" data-i="' + i + '" data-tipo="' + (path.indexOf('capacidade') === 0 ? 'tocar' : 'regra') + '" aria-label="' + esc(u('enviar_lixo')) + ' ' + (i + 1) + '">' + ic('trash') + '</button></li>';
  });
  h += '</ol><div class="add-row"><label class="sr" for="' + id + '-novo">' + esc(u('nova_tipo')) + '</label><input id="' + id + '-novo" data-new="' + path + '" placeholder="' + esc(ph) + '"><button class="btn" data-act="add" data-path="' + path + '">' + ic('plus') + esc(u('adicionar')) + '</button></div></fieldset>';
  return h;
}
function fToggle(path, label) {
  var on = !!getP(estado.draft, path);
  return '<label class="switch"><input type="checkbox" data-bool="' + path + '"' + (on ? ' checked' : '') + '><span class="track" aria-hidden="true"><span class="knob"></span></span><span class="sw-text"><strong>' + label + '</strong><span class="sw-state' + (on ? ' on' : '') + '">' + (on ? ic('check-circle', 'sm') + u('ligado') : ic('minus', 'sm') + u('desligado')) + '</span></span></label>';
}
function fSeg(path, label, opts) {
  var v = getP(estado.draft, path), n = fid(path), h = '<fieldset class="field"><legend>' + label + '</legend><div class="seg">';
  opts.forEach(function (o) { h += '<label><input type="radio" name="' + n + '" data-radio="' + path + '" value="' + o[0] + '"' + (String(v) === o[0] ? ' checked' : '') + '><span class="ok">' + ic('check', 'sm') + '</span>' + o[1] + '</label>'; });
  return h + '</div></fieldset>';
}
function fmtNotas(v) { return v + ' ' + (v == 1 ? u('nota_uma') : u('notas_varias')); }
function fmtDur(v) { return u('ate') + ' ' + v + ' ' + u('segundos'); }
function fmtMem(v) { return v == 0 ? u('nao_lembra') : u('lembra') + ' ' + v + ' ' + u('mensagens'); }
function fRange(path, label, min, max, fmt, hint) {
  var v = getP(estado.draft, path), id = fid(path);
  return '<div class="field"><label for="' + id + '">' + label + ': <span class="range-out" data-out="' + path + '">' + fmt(v) + '</span></label><input type="range" id="' + id + '" min="' + min + '" max="' + max + '" value="' + v + '" data-num="' + path + '"' + (hint ? ' aria-describedby="' + id + '-h"' : '') + '>' + hintH(id, hint) + '</div>';
}
function badge(b) { return '<span class="badge ' + b[2] + '">' + ic(b[0], 'sm') + b[1] + '</span>'; }
function guia(t) { return '<div class="guia">' + ic('compass') + '<p><strong>' + u('orientacao') + '</strong> ' + t + '</p></div>'; }
function soOriginal(sec) { return '<div class="safety"><button class="link" data-act="reset" data-sec="' + sec + '">' + ic('reset', 'sm') + u('voltar') + '</button></div>'; }
function safetyPainel(sec) {
  return '<div class="safety"><button class="link" data-act="undo">' + ic('undo', 'sm') + u('desfazer') + '</button>' + (sec ? '<span class="sep" aria-hidden="true">·</span><button class="link" data-act="reset" data-sec="' + sec + '">' + ic('reset', 'sm') + u('voltar') + '</button>' : '') + '</div>';
}
function aiBlock(key, first) {
  var a = estado.ai[key];
  var h = '<div class="ai-step"><span class="step-n">' + u('passo') + '</span><button class="btn ai" data-act="ai" data-key="' + key + '">' + ic('sparkles') + u('sugerir') + '</button>' +
    (first ? '<span class="ai-flow">' + ic('right', 'sm') + '<span><b>2.</b> ' + u('fluxo_2').replace('2. ', '') + '</span>' + ic('right', 'sm') + '<span><b>3.</b> ' + u('fluxo_3').replace('3. ', '') + '</span></span>' : '<span class="ai-note">' + u('ai_nota') + '</span>') + '</div>';
  if (a === 'load') h += '<div class="carregar" role="status"><span class="spin" aria-hidden="true"></span>' + u('ai_a_preparar') + '</div>';
  else if (a && a.erro) h += '<div class="proposta" role="alert"><p class="t">' + ic('alert') + esc(a.erro) + '</p></div>';
  else if (typeof a === 'string') h += '<div class="proposta"><p class="t">' + ic('sparkles') + u('ai_titulo') + '</p><label class="sr" for="ai-' + key + '">' + u('ai_titulo') + '</label><textarea id="ai-' + key + '" data-ai="' + key + '" rows="3">' + esc(a) + '</textarea><div class="acoes"><button class="btn primary" data-act="ai-use" data-key="' + key + '">' + ic('check') + u('usar') + '</button><button class="btn" data-act="ai-dismiss" data-key="' + key + '">' + u('ignorar') + '</button></div></div>';
  return h;
}
function pageHead(t, lead, imp, sec) {
  return '<div class="page-head"><div><h1>' + t + '</h1><p class="lead">' + lead + '</p><div class="badges">' + badge(imp) + '</div></div>' + soOriginal(sec) + '</div>';
}

var ALL = ['pergunta', 'comportamento', 'repertorio', 'fala'];
var MAPED = {
  pergunta: { t: u('pergunta'), imp: ['eye', u('so_teste'), 'neutro'], af: ALL, sec: null },
  comportamento: { t: u('nav_comp'), imp: ['globe', u('vale_todas'), 'azul'], af: ['comportamento', 'fala'], sec: 'comportamento' },
  repertorio: { t: u('nav_rep'), imp: ['book', u('afeta_assunto'), 'neutro'], af: ['repertorio', 'fala'], sec: 'repertorio' },
  fala: { t: u('fala_t'), imp: ['bolt', u('muda_som'), 'ambar'], af: ['fala', 'comportamento'], sec: 'comportamento' }
};
function corpoMapa(key) {
  if (key === 'pergunta') return '<div class="field"><label for="sim-q2">' + u('pergunta_teste') + '</label><input id="sim-q2" data-simq value="' + esc(estado.sim.q) + '" placeholder="' + esc(u('sim_ph')) + '"></div><div><button class="btn primary" data-act="sim-run">' + ic('play') + u('simular') + '</button></div>';
  if (key === 'comportamento' || key === 'fala') return fArea('comportamento', u('como_responde'), u('ph_comp'), null, 8);
  if (key === 'repertorio') {
    var h = '<ul class="mini-rep">';
    estado.draft.repertorio.assuntos.forEach(function (a) { h += '<li><span class="ponto ' + a.estado + '" aria-hidden="true"></span><span class="nm">' + esc(a.titulo || u('sem_titulo')) + '</span></li>'; });
    return h + '</ul><div><button class="link" data-act="nav" data-view="repertorio">' + ic('right', 'sm') + u('abrir_rep') + '</button></div>';
  }
  return '';
}
function estadoPill(e) { return e === 'ar' ? '<span class="st ar">' + ic('check-circle', 'sm') + u('no_ar') + '</span>' : '<span class="st fora">' + ic('pause', 'sm') + u('fora') + '</span>'; }
function seta() { return '<div class="seta" aria-hidden="true"><svg viewBox="0 0 14 22"><path d="M7 0v19M2 14l5 6 5-6" stroke="currentColor" stroke-width="1.8" fill="none"/></svg></div>'; }
function tags() { return '<span class="tag sim">' + ic('target', 'sm') + u('afetado') + '</span><span class="tag nao">' + ic('minus', 'sm') + u('nao_afetado') + '</span>'; }
function cls(id) { if (!estado.sel) return ''; var e = MAPED[estado.sel]; if (!e) return ''; var r = e.af.indexOf(id) >= 0 ? ' afetado' : ''; if (estado.sel === id) r += ' sel'; return r; }
function falaNode() {
  var p = parseQ(estado.sim.q), av = estado.draft.avancado, cap = estado.draft.capacidade, nm = nomesNotas(p.semis, cap.nomes);
  var showK = av.ferramentas.teclado && cap.acenderTeclado, showG = av.ferramentas.guitarra && cap.mostrarDigitacao;
  var h = '<div class="instr">' + orb() + (showK ? kbd(p.semis, 240, 60, u('teclado')) : '<span class="off">' + ic('minus', 'sm') + u('teclado_off') + '</span>') + (showG ? gtr(p.shape, 180, 60, true, u('guitarra')) : '<span class="off">' + ic('minus', 'sm') + u('guitarra_off') + '</span>') + '</div>';
  h += '<p class="cap">' + ic('play', 'sm') + '<span>' + esc(p.nome) + ' · ' + esc(nm.join(' · ')) + '</span></p>';
  if (estado.sim.done) h += '<p class="bolha">' + esc(resposta(estado.draft, estado.sim.q).txt) + '</p>';
  return h;
}
function aiEstado(key) {
  var a = estado.ai[key];
  if (a === 'load') return '<div class="carregar" role="status"><span class="spin" aria-hidden="true"></span>' + u('ai_a_preparar') + '</div>';
  if (a && a.erro) return '<div class="proposta" role="alert"><p class="t">' + ic('alert') + esc(a.erro) + '</p></div>';
  if (typeof a === 'string') return '<div class="proposta"><p class="t">' + ic('sparkles') + u('ai_titulo') + '</p><label class="sr" for="ai-' + key + '">' + u('ai_titulo') + '</label><textarea id="ai-' + key + '" data-ai="' + key + '" rows="3">' + esc(a) + '</textarea><div class="acoes"><button class="btn primary" data-act="ai-use" data-key="' + key + '">' + ic('check') + u('usar') + '</button><button class="btn" data-act="ai-dismiss" data-key="' + key + '">' + u('ignorar') + '</button></div></div>';
  return '';
}
function editorCabeca(titulo, imp, aiKey, sec, fechar) {
  var h = '<header class="editor-h"><h1' + (fechar ? ' id="painel-t"' : '') + '>' + esc(titulo) + '</h1>' + (imp ? badge(imp) : '');
  if (aiKey) h += '<button class="btn compact ai" data-act="ai" data-key="' + aiKey + '">' + ic('sparkles') + u('sugerir') + '</button>';
  if (sec) h += '<button class="link" data-act="reset" data-sec="' + sec + '">' + ic('reset', 'sm') + u('voltar') + '</button>';
  if (fechar) h += '<button class="icon-btn" data-act="close-panel" aria-label="' + esc(u('fechar_painel')) + '">' + ic('x') + '</button>';
  return h + '</header>' + (aiKey ? aiEstado(aiKey) : '');
}
function dica(t) {
  if (!t) return '';
  return '<details class="dica"><summary>' + ic('info', 'sm') + u('orientacao') + '</summary><p>' + esc(t) + '</p></details>';
}
function previa() {
  return '<details class="prev-fold"><summary>' + ic('eye', 'sm') + u('prev_t') + '</summary><div id="preview">' + renderPreview() + '</div></details>';
}
function itensColuna() {
  if (estado.view === 'avancado') {
    var itens = [
      { id: 'limites', t: u('limites_t') },
      { id: 'idioma', t: u('lingua') },
      { id: 'memoria', t: u('memoria') },
      { id: 'ferramentas', t: u('ferramentas') },
      { id: 'instrucoes', t: u('instrucoes') }
    ];
    if (estado.perfil === 'admin') itens.push({ id: 'acesso', t: u('acesso') });
    return itens;
  }
  return [];
}
function renderListaRep() {
  var ass = estado.draft.repertorio.assuntos;
  if (estado.repSel >= ass.length) estado.repSel = 0;
  var h = '<p class="col2-t">' + u('nav_rep') + '</p><div class="rep-tools"><div class="field"><label class="sr" for="rep-q">' + u('procurar') + '</label><input id="rep-q" type="search" data-repq value="' + esc(estado.repQuery) + '" placeholder="' + esc(u('ph_busca')) + '"></div>';
  h += '<div class="seg" role="group" aria-label="' + esc(u('filtrar')) + '">' + [['todos', u('todos')], ['ar', u('no_ar')], ['fora', u('fora')]].map(function (o) { return '<button class="filt" data-act="rep-filter" data-f="' + o[0] + '" aria-pressed="' + (estado.repFilter === o[0]) + '">' + o[1] + '</button>'; }).join('') + '</div>';
  h += '<button class="btn" data-act="rep-new">' + ic('plus') + u('novo') + '</button><button class="btn" data-act="estudar">' + ic('book') + u('estudar') + '</button></div><ul class="sublista">';
  var algum = false;
  ass.forEach(function (a, i) {
    if (estado.repFilter !== 'todos' && a.estado !== estado.repFilter) return;
    if (estado.repQuery && (a.titulo + ' ' + a.conteudo).toLowerCase().indexOf(estado.repQuery.toLowerCase()) < 0) return;
    algum = true;
    var on = estado.repAberto && i === estado.repSel;
    h += '<li><button type="button" class="subitem" data-act="rep-sel" data-i="' + i + '"' + (on ? ' aria-current="true"' : '') + '><span class="ponto ' + a.estado + '" aria-hidden="true"></span><span class="nm">' + esc(a.titulo || u('sem_titulo')) + '</span><span class="sr">' + (a.estado === 'ar' ? u('no_ar') : u('fora')) + '</span></button></li>';
  });
  if (!algum) h += '<li class="lista-vazia">' + (ass.length ? u('ph_busca') : u('vazia_d')) + '</li>';
  return h + '</ul>';
}
function renderCol2() {
  if (estado.view === 'repertorio') return renderListaRep();
  var nome = { avancado: u('nav_adv') }[estado.view] || '';
  var h = '<p class="col2-t">' + nome + '</p><ul class="sublista">';
  itensColuna().forEach(function (it) {
    var on = estado.foco === it.id;
    h += '<li><button type="button" class="subitem" data-act="foco" data-key="' + it.id + '"' + (on ? ' aria-current="true"' : '') + '><span>' + esc(it.t) + '</span>' + (it.n != null ? '<span class="count">' + it.n + '</span>' : '') + '</button></li>';
  });
  return h + '</ul>';
}
function renderAssunto() {
  var ass = estado.draft.repertorio.assuntos;
  if (!estado.repAberto || !ass.length || estado.repSel >= ass.length) return '<div class="espera"><p>' + u('escolha') + '</p></div>';
  var a = ass[estado.repSel], p = 'repertorio.assuntos.' + estado.repSel;
  return editorCabeca(a.titulo || u('novo'), ['book', u('afeta_assunto'), 'neutro'], 'pg-repertorio', 'repertorio') +
    '<div class="editor-acoes">' + fSeg(p + '.estado', u('estado'), [['ar', u('no_ar')], ['fora', u('fora')]]) +
    '<button class="btn" data-act="del" data-path="repertorio.assuntos" data-i="' + estado.repSel + '">' + ic('trash') + u('enviar_lixo') + '</button></div>' +
    dica(u('guia_rep')) + fInput(p + '.titulo', u('titulo'), u('ph_titulo')) + fArea(p + '.conteudo', u('conteudo'), u('ph_conteudo'), null, 8) + fInput(p + '.quando', u('quando_consultar'), u('ph_quando'));
}
function renderFoco() {
  var id = estado.foco;
  if (!id && estado.view !== 'repertorio') return '<div class="espera"><p>' + u('escolha') + '</p></div>';
  if (estado.view === 'avancado') {
    var cab = function (t, imp) { return editorCabeca(t, imp, 'pg-avancado', 'avancado'); };
    if (id === 'limites') return cab(u('limites_t'), ['gauge', u('limites'), 'ambar']) + fRange('avancado.maxNotas', u('notas_vez'), 1, 8, fmtNotas) + fRange('avancado.duracao', u('duracao'), 2, 20, fmtDur) + fSeg('avancado.andamento', u('velocidade'), [['muito-lento', u('muito')], ['lento', u('devagar')], ['moderado', u('moderada')]]) + previa();
    if (id === 'idioma') return cab(u('lingua'), ['globe', u('vale_todas'), 'azul']) + fSeg('avancado.idioma', u('lingua_resp'), [['pt-PT', 'PT-PT'], ['pt-BR', 'PT-BR'], ['en', 'EN']]) + previa();
    if (id === 'memoria') return cab(u('memoria'), ['gauge', u('limites'), 'ambar']) + fRange('avancado.memoria', u('o_maestro'), 0, 30, fmtMem, u('mem_hint')) + previa() + '<div class="editor-acoes"><button class="btn danger" data-act="zerar-memoria">' + ic('trash') + u('zerar') + '</button><p class="dica-linha">' + u('zerar_nota') + '</p></div>';
    if (id === 'ferramentas') return cab(u('ferramentas'), ['bolt', u('muda_som'), 'ambar']) + fToggle('avancado.ferramentas.teclado', u('teclado')) + fToggle('avancado.ferramentas.guitarra', u('guitarra')) + fToggle('avancado.ferramentas.repertorio', u('consulta_rep')) + fToggle('avancado.ferramentas.tradutor', u('tradutor_notas')) + fToggle('avancado.ferramentas.exercicios', u('exercicios')) + previa();
    if (id === 'instrucoes') return cab(u('instrucoes'), ['gauge', u('limites'), 'ambar']) + fArea('avancado.instrucoes', u('texto_segue'), u('ph_instr'), null, 10) + previa();
    if (id === 'acesso' && estado.perfil === 'admin') {
      var alvo = 'admin';
      return editorCabeca(u('acesso'), null, '', '') + '<p class="dica-linha">' + u('acesso_nota') + '</p>' +
        '<form id="form-senha" class="grid2"><div class="field"><label for="senha-atual-' + alvo + '">' + u('senha_atual') + '</label><input id="senha-atual-' + alvo + '" type="password" autocomplete="current-password"></div><div class="field"><label for="senha-nova-' + alvo + '">' + u('senha_nova') + '</label><input id="senha-nova-' + alvo + '" type="password" autocomplete="new-password"></div><div><button class="btn" type="submit">' + u('alterar_senha') + '</button></div></form>' +
        '<label class="switch"><input type="checkbox" data-bool="remotoRascunho"' + (estado.remotoRascunho ? ' checked' : '') + '><span class="track" aria-hidden="true"><span class="knob"></span></span><span class="sw-text"><strong>' + u('remoto_ligar') + '</strong></span></label>' +
        '<div><button class="btn" data-act="repor-teste">' + u('repor_teste') + '</button></div>';
    }
  }
  if (estado.view === 'repertorio') return renderAssunto();
  return '<div class="espera"><p>' + u('escolha') + '</p></div>';
}
var AND = { 'muito-lento': 'muito devagar', lento: 'devagar', moderado: 'em andamento moderado' };
var IDI = { 'pt-PT': 'português de Portugal', 'pt-BR': 'português do Brasil', en: 'inglês' };
function resposta(st, q) {
  var av = st.avancado, cap = st.capacidade, p = parseQ(q), nm = nomesNotas(p.semis, cap.nomes), f = av.ferramentas, t = '';
  if (av.idioma === 'en') {
    var en = nomesNotas(p.semis, 'c-d-e');
    t = 'Let us play ' + en.join(', ') + '. ';
    if (av.maxNotas < 3) t += 'I will play it in parts. ';
    if (f.exercicios) t += 'Exercise: play it three times, slowly.';
  } else {
    t = 'Vamos tocar ' + p.nome + ': ' + nm.join(', ') + '. ';
    if (f.teclado) t += (av.idioma === 'pt-BR' ? 'No teclado musical, o polegar fica no ' : 'No teclado musical, põe o polegar no ') + nm[0] + '. ';
    if (av.maxNotas < 3) t += nm[0] + ' e ' + nm[1] + ', depois ' + nm[2] + '. ';
    else t += (AND[av.andamento] || 'devagar') + ', uma nota de cada vez. ';
    if (f.exercicios) t += av.idioma === 'pt-BR' ? 'Exercício: toque três vezes, devagar.' : 'Exercício: toca o acorde três vezes, devagar.';
  }
  return { txt: t.trim(), p: p, nm: nm, k: f.teclado && cap.acenderTeclado, g: f.guitarra && cap.mostrarDigitacao };
}
function diffs(a, b) {
  var r = [];
  if (a.maxNotas !== b.maxNotas) r.push(['keys', fmtNotas(b.maxNotas)]);
  if (a.duracao !== b.duracao) r.push(['clock', fmtDur(b.duracao)]);
  if (a.andamento !== b.andamento) r.push(['gauge', AND[b.andamento] || b.andamento]);
  if (a.idioma !== b.idioma) r.push(['globe', IDI[b.idioma] || b.idioma]);
  if (a.memoria !== b.memoria) r.push(['memory', fmtMem(b.memoria)]);
  var N = { teclado: u('teclado'), guitarra: u('guitarra'), repertorio: u('consulta_rep'), tradutor: u('tradutor_notas'), exercicios: u('exercicios') };
  Object.keys(N).forEach(function (k) { if (a.ferramentas[k] !== b.ferramentas[k]) r.push([b.ferramentas[k] ? 'check-circle' : 'minus', N[k]]); });
  if (a.instrucoes !== b.instrucoes) r.push(['edit', u('instrucoes')]);
  return r;
}
function versaoBox(st, nova, q) {
  var r = resposta(st, q), av = st.avancado;
  return '<div class="versao' + (nova ? ' nova' : '') + '"><p class="vt">' + (nova ? ic('eye', 'sm') + u('com_alteracoes') : ic('check-circle', 'sm') + u('agora_alunos')) + '<span class="chip">' + (nova ? u('ainda_nao') : u('em_uso')) + '</span></p><p class="txt">' + esc(r.txt) + '</p><div class="instr">' +
    (r.k ? kbd(r.p.semis, 200, 62, u('teclado')) : '<span class="off">' + ic('minus', 'sm') + u('teclado_off') + '</span>') +
    (r.g ? gtr(r.p.shape, 150, 62, true, u('guitarra')) : '<span class="off">' + ic('minus', 'sm') + u('guitarra_off') + '</span>') + '</div><p class="hint">' + ic('clock', 'sm') + '<span>' + fmtNotas(av.maxNotas) + ' · ' + fmtDur(av.duracao) + '</span></p></div>';
}
function renderPreview() {
  var d = diffs(estado.saved.avancado, estado.draft.avancado), q = estado.prevQ;
  var h = '<h2>' + ic('eye') + u('prev_t') + '</h2><div class="field"><label for="prev-q">' + u('pergunta_teste') + '</label><input id="prev-q" data-prevq value="' + esc(q) + '" placeholder="' + esc(u('sim_ph')) + '"></div>';
  h += '<div><p class="lbl">' + u('o_que_muda') + '</p><ul class="muda">' + (d.length ? d.map(function (x) { return '<li>' + ic(x[0], 'sm') + '<span>' + esc(x[1]) + '</span></li>'; }).join('') : '<li class="nada">' + ic('check-circle', 'sm') + '<span>' + u('nada_mudou') + '</span></li>') + '</ul></div>';
  return h + versaoBox(estado.saved, false, q) + versaoBox(estado.draft, true, q);
}

function renderComportamento() {
  return editorCabeca(u('nav_comp'), ['globe', u('vale_todas'), 'azul'], '', 'comportamento') + dica(u('guia_comp')) + fArea('comportamento', u('como_responde'), u('ph_comp'), null, 16);
}
function renderMapa() {
  var ass = estado.draft.repertorio.assuntos, fora = ass.filter(function (a) { return a.estado === 'fora'; }).length;
  var ed = !!(estado.sel && MAPED[estado.sel]);
  var h = '<div class="mapa-palco' + (ed ? ' com-painel editing' : '') + '"><div class="mapa-topo"><div><h1>' + u('mapa_t') + '</h1><p class="dica-linha">' + u('mapa_lead') + '</p></div><button class="btn primary" data-act="sim-open">' + ic('play') + u('simular') + '</button></div><div class="mapa-corpo">';
  h += '<section class="fluxo" aria-labelledby="fl-t"><div class="col-t"><h2 id="fl-t">' + u('caminho') + '</h2><p>' + u('caminho_sub') + '</p></div>';
  if (estado.sim.open) h += '<div class="sim-box"><div class="field"><label for="sim-q">' + u('pergunta_teste') + '</label><input id="sim-q" data-simq value="' + esc(estado.sim.q) + '" placeholder="' + esc(u('sim_ph')) + '"></div><button class="btn primary" data-act="sim-run">' + ic('play') + u('sim_correr') + '</button><button class="icon-btn" data-act="sim-close" aria-label="' + esc(u('fechar_sim')) + '">' + ic('x') + '</button></div><p class="sim-estado" role="status" id="sim-estado"></p>';
  h += '<button class="node n-pergunta' + cls('pergunta') + '" data-act="open" data-key="pergunta" data-node="pergunta">' + ic('msg') + '<span style="flex:1"><span class="node-t"><h3>' + u('pergunta') + '</h3>' + tags() + '</span><span class="q">' + esc(estado.sim.q) + '</span></span></button>' + seta();
  h += '<button class="node n-contexto' + cls('comportamento') + '" data-act="open" data-key="comportamento" data-node="comportamento"><span class="avatar">' + ILU.avatar + '</span><span class="info"><span class="node-t"><h3>' + u('nav_comp') + '</h3>' + tags() + '</span><span class="sub">' + u('guia_comp') + '</span></span></button>' + seta();
  h += '<button class="node" data-act="open" data-key="repertorio" data-node="repertorio">' + ic('shelf') + '<span style="flex:1"><span class="node-t"><h3>' + u('nav_rep') + '</h3>' + tags() + '</span><span class="sub">' + ass.length + ' ' + u('assuntos_n') + ' · ' + fora + ' ' + u('fora_n') + '</span></span></button>' + seta();
  h += '<button class="node n-fala' + cls('fala') + '" data-act="open" data-key="fala" data-node="fala"><span class="node-t"><h3>' + u('fala_t') + '</h3>' + tags() + '</span>' + falaNode() + '</button></section>';
  if (ed) h += painel();
  return h + '</div></div>';
}
function painel() {
  var e = MAPED[estado.sel];
  var texto = estado.sel === 'comportamento' || estado.sel === 'fala' ? u('guia_comp') : u('guia_rep');
  return '<aside class="painel" aria-labelledby="painel-t">' + editorCabeca(e.t, e.imp, estado.sel, e.sec, true) + dica(texto) + corpoMapa(estado.sel) + '</aside>';
}
function renderLixeira() {
  var t = estado.draft.trash;
  var h = '<header class="editor-h"><h1>' + u('lixo') + '</h1>' + (t.length ? '<button class="btn danger" data-act="empty">' + ic('trash') + u('esvaziar') + '</button>' : '') + '</header><p class="dica-linha">' + u('lixo_lead') + '</p>';
  if (!t.length) return h + '<div class="espera"><p><strong>' + u('vazia_t') + '</strong></p><p>' + u('vazia_d') + '</p></div>';
  h += '<table class="lix"><thead><tr><th scope="col">' + u('tipo') + '</th><th scope="col">' + u('titulo') + '</th><th scope="col">' + u('apagado') + '</th><th scope="col"><span class="sr">' + u('restaurar') + '</span></th></tr></thead><tbody>';
  t.forEach(function (x, i) {
    var tipo = x.tipo === 'assunto' ? u('assunto') : x.origemLista === 'tocar' ? u('regra_tocar') : u('regra_aula');
    h += '<tr><td><span class="tipo">' + ic(x.icone) + tipo + '</span></td><td>' + esc(x.titulo) + '</td><td>' + ic('clock', 'sm') + ' ' + esc(dataCurta(x.em)) + '</td><td style="text-align:right"><button class="btn" data-act="restore" data-i="' + i + '">' + ic('undo') + u('restaurar') + '</button></td></tr>';
  });
  return h + '</tbody></table>';
}
function renderFoot() {
  var st = estado.status, nomes = nomesSec() || '—';
  var msg = { sincronizado: estado.msg || u('msg_sinc'), pendente: u('msg_pend') + nomes + '.', salvo: u('msg_salvo').replace('{h}', estado.savedAt || horaIso()), erro: estado.erroTexto || u('msg_erro') }[st];
  var pills = { sincronizado: ['check-circle', u('sinc')], pendente: ['edit', u('pend')], salvo: ['check', u('salvo')], erro: ['alert', u('erro')] };
  var aviso = estado.erroTexto || u('erro_banner').replace('{s}', nomes);
  var h = '<div class="erro-banner" role="alert"' + (st === 'erro' ? '' : ' hidden') + '>' + ic('alert') + '<div class="txt"><strong>' + u('erro') + '.</strong> ' + esc(aviso) + '</div></div>';
  h += '<div class="savebar" id="barra" role="region" aria-label="' + esc(u('pend')) + '"><span class="pill ' + st + '" role="status">' + ic(pills[st][0]) + pills[st][1] + '</span><span class="savemsg">' + esc(msg) + '</span><div class="save-acoes">';
  if (st === 'salvo') h += '<button class="btn" data-act="hist-open">' + ic('history') + u('ver_hist') + '</button><button class="btn primary" data-act="undo">' + ic('undo') + u('desfazer') + '</button>';
  else if (st === 'pendente' || st === 'erro') h += '<button class="btn" data-act="undo">' + ic('undo') + u('desfazer') + '</button><button class="btn" data-act="discard">' + u('descartar') + '</button><button class="btn primary" data-act="save">' + ic('check') + (estado.aGuardar ? u('a_guardar') : u('guardar')) + '</button>';
  else h += '<button class="btn" data-act="hist-open">' + ic('history') + u('historico') + '</button>';
  document.getElementById('foot').innerHTML = h + '</div></div>';
}
function renderNav() {
  var c = changed();
  var itens = [
    ['mapa', 'map', u('nav_mapa')], ['comportamento', 'user', u('nav_comp')], ['repertorio', 'shelf', u('nav_rep')], ['avancado', 'sliders', u('nav_adv')]
  ];
  var h = '<p class="side-t">Maestro</p>';
  itens.forEach(function (b) {
    var k = b[0] === 'lixeira' ? 'trash' : b[0];
    var slot = c.indexOf(k) >= 0 ? '<span class="slot dirty">' + ic('edit', 'sm') + u('alterado') + '</span>' : '<span class="slot"></span>';
    h += '<button class="nav" data-view="' + b[0] + '"' + (estado.view === b[0] ? ' aria-current="page"' : '') + '>' + ic(b[1]) + b[2] + slot + '</button>';
  });
  h += '<hr><p class="side-t">' + u('pastas') + '</p>';
  var n = estado.draft ? estado.draft.trash.length : 0;
  h += '<button class="nav" data-view="lixeira"' + (estado.view === 'lixeira' ? ' aria-current="page"' : '') + '>' + ic('trash') + u('lixo') + '<span class="slot badge-n" aria-label="' + n + ' ' + u('itens') + '">' + n + '</span></button>';
  h += '<button class="nav" data-act="hist-open">' + ic('history') + u('hist') + '</button>';
  h += '<div class="side-foot">' + ic('info', 'sm') + '<span>' + u('nota_lado') + '</span></div>';
  document.getElementById('side').innerHTML = h;
}
function renderOverlay() {
  var o = document.getElementById('overlay'), h = '';
  if (estado.hist) {
    h += '<div class="gaveta-fundo" data-act="hist-close"></div><aside class="gaveta" role="dialog" aria-modal="true" aria-labelledby="hist-t"><div class="gaveta-h"><div><h2 id="hist-t">' + u('hist') + '</h2><p class="lead">' + u('hist_lead') + '</p></div><button class="icon-btn" data-act="hist-close" aria-label="' + esc(u('fechar_hist')) + '">' + ic('x') + '</button></div>';
    h += '<div class="gaveta-f">' + [['all', u('tudo')], ['comportamento', u('nav_comp')], ['repertorio', u('nav_rep')], ['avancado', u('nav_adv')]].map(function (x) { return '<button class="filt" data-act="hist-filter" data-f="' + x[0] + '" aria-pressed="' + (estado.histFilter === x[0]) + '">' + x[1] + '</button>'; }).join('') + '</div><ol>';
    if (estado.histFilter !== 'all') h += '<p class="hint">' + ic('info') + '<span>' + u('hist_nota') + '</span></p>';
    estado.versoes.forEach(function (v) {
      if (estado.histFilter !== 'all') {
        var blob = ((v.nome || '') + ' ' + JSON.stringify(v.resumo || '')).toLowerCase();
        var palavra = estado.histFilter === 'repertorio' ? 'repert' : estado.histFilter === 'comportamento' ? 'comport' : estado.histFilter;
        var rotulo = u(estado.histFilter === 'repertorio' ? 'nav_rep' : estado.histFilter === 'comportamento' ? 'nav_comp' : 'nav_adv').toLowerCase();
        if (blob.indexOf(palavra) < 0 && blob.indexOf(rotulo) < 0 && !(estado.histFilter === 'comportamento' && (blob.indexOf('contexto') >= 0 || blob.indexOf('capacidade') >= 0))) return;
      }
      var atual = !v.saiuEm;
      h += '<li class="' + (atual ? 'atual' : '') + '"><span class="pt" aria-hidden="true"></span><div><p class="q">' + ic('clock', 'sm') + ' ' + esc(dataCurta(v.entrouEm)) + '</p><p class="o">' + esc(v.nome || (v.resumo && v.resumo.simples && (v.resumo.simples.entrou || []).slice(0, 2).join(' · ')) || u('em_vigor')) + '</p>';
      h += '<label class="sr" for="nome-' + v.id + '">' + u('dar_nome') + '</label><input id="nome-' + v.id + '" data-nome="' + v.id + '" value="' + esc(v.nome || '') + '" placeholder="' + esc(u('nome_ph')) + '">';
      h += atual ? '<p class="q">' + ic('check-circle', 'sm') + ' ' + u('em_vigor') + '</p>' : '<button class="link" data-act="hist-restore" data-i="' + v.id + '">' + ic('undo', 'sm') + u('repor') + '</button>';
      h += '</div></li>';
    });
    h += '</ol></aside>';
  }
  if (estado.dlg === 'empty') h += '<div class="dlg-fundo"><div class="dlg" role="alertdialog" aria-modal="true" aria-labelledby="dl-t" aria-describedby="dl-d"><h2 id="dl-t">' + u('esvaziar_t') + '</h2><p id="dl-d">' + u('esvaziar_d') + '</p><div class="acoes"><button class="btn" data-act="dlg-close">' + u('cancelar') + '</button><button class="btn danger fill" data-act="empty-ok">' + ic('trash') + u('esvaziar') + '</button></div></div></div>';
  o.innerHTML = h;
}
function render(keep) {
  if (!estado.draft) return;
  MAPED.pergunta.t = u('pergunta');
  MAPED.comportamento.t = u('nav_comp');
  MAPED.repertorio.t = u('nav_rep');
  MAPED.fala.t = u('fala_t');
  var c = document.getElementById('content'), y = c.scrollTop;
  var col2 = document.getElementById('col2');
  var mostraLista = estado.view === 'repertorio' || estado.view === 'avancado';
  if (col2) { col2.hidden = !mostraLista; col2.innerHTML = mostraLista ? renderCol2() : ''; }
  var main = estado.view === 'mapa' ? renderMapa() : estado.view === 'lixeira' ? renderLixeira() : estado.view === 'comportamento' ? renderComportamento() : renderFoco();
  c.innerHTML = main;
  if (keep) c.scrollTop = y;
  document.querySelectorAll('textarea.auto').forEach(function (t) { t.style.height = 'auto'; t.style.height = Math.max(44, t.scrollHeight + 3) + 'px'; });
  renderFoot(); renderNav(); renderOverlay();
  var faixa = document.getElementById('faixa');
  faixa.hidden = estado.perfil !== 'teste';
  faixa.textContent = u('faixa');
}
function refresh() {
  var p = pending();
  if (p && estado.status !== 'erro') estado.status = 'pendente';
  if (!p && (estado.status === 'pendente' || estado.status === 'erro')) estado.status = 'sincronizado';
  guardarLocal();
  renderFoot(); renderNav();
}
function pushUndo() { estado.undo.push(clone(estado.draft)); if (estado.undo.length > 40) estado.undo.shift(); estado.anterior = null; localStorage.removeItem(chaveAnterior()); }
function change(fn) { pushUndo(); fn(); estado.msg = ''; refresh(); render(true); }

function modeloDe(dados) {
  var p = dados.painel || dados.fabrica;
  var cap = p.capacidade, av = p.avancado;
  var quando = p.quando || {};
  var assuntos = (dados.itens || []).filter(function (i) { return i.tipo === 'topico'; }).map(function (i) {
    return { id: i.id, titulo: i.titulo, conteudo: i.conteudo, estado: i.ativo ? 'ar' : 'fora', quando: quando['topico:' + String(i.id).toLowerCase()] || '', novo: false, origem: i.origem, tituloBase: i.tituloBase, conteudoBase: i.conteudoBase };
  });
  var trash = [];
  ((dados.lixeira && dados.lixeira.regras) || []).forEach(function (r) {
    trash.push({ tipo: 'regra', icone: r.origem === 'tocar' ? 'keys' : 'user', titulo: r.texto, em: r.em || '', origemLista: r.origem === 'tocar' ? 'tocar' : 'aula', id: r.id, valor: r.texto });
  });
  ((dados.lixeira && dados.lixeira.itens) || []).forEach(function (it) {
    trash.push({ tipo: 'assunto', icone: 'shelf', titulo: it.titulo, em: it.em || '', origemLista: 'aula', id: it.id, item: it });
  });
  return {
    comportamento: typeof dados.comportamentoTexto === 'string' ? dados.comportamentoTexto : '',
    contexto: { personalidade: dados.contexto.quem, jeito: p.jeito || '', regras: (dados.contexto.regras || []).map(function (r) { return r.texto; }), ids: (dados.contexto.regras || []).map(function (r) { return r.id; }), manual: p.manual || '' },
    capacidade: clone(cap),
    repertorio: { assuntos: assuntos },
    avancado: Object.assign(clone(av), { instrucoes: dados.instrucoes || '' }),
    trash: trash
  };
}
function pacote(forcar) {
  var d = estado.draft, quando = {};
  d.repertorio.assuntos.forEach(function (a) { if (a.quando && a.id && !a.novo) quando['topico:' + String(a.id).toLowerCase()] = a.quando; });
  return {
    versaoBase: estado.versaoBase, forcar: !!forcar, nome: estado.nome || null,
    contexto: { quem: d.contexto.personalidade, regras: d.contexto.regras.map(function (texto, i) { return { id: d.contexto.ids[i] || '', texto: texto }; }) },
    painel: { comportamento: d.comportamento, jeito: d.contexto.jeito, manual: d.contexto.manual, quando: quando, capacidade: {
      regras: d.capacidade.regras, teclado: d.capacidade.teclado, guitarra: d.capacidade.guitarra, acenderTeclado: d.capacidade.acenderTeclado, mostrarDigitacao: d.capacidade.mostrarDigitacao, nomes: d.capacidade.nomes, indice: d.capacidade.indice, consulta: d.capacidade.consulta, tonalidades: d.capacidade.tonalidades, tradutor: d.capacidade.tradutor, fala: d.capacidade.fala
    }, avancado: { maxNotas: d.avancado.maxNotas, duracao: d.avancado.duracao, andamento: d.avancado.andamento, idioma: d.avancado.idioma, memoria: d.avancado.memoria, ferramentas: d.avancado.ferramentas } },
    instrucoes: d.avancado.instrucoes,
    assuntos: d.repertorio.assuntos.map(function (a) { return { id: a.id, titulo: a.titulo, conteudo: a.conteudo, ativo: a.estado === 'ar', novo: !!a.novo }; }),
    lixeira: {
      regras: d.trash.filter(function (x) { return x.tipo !== 'assunto'; }).map(function (x) { return { id: x.id || '', texto: x.valor, avancada: false, origem: x.origemLista, em: x.em }; }),
      itens: d.trash.filter(function (x) { return x.tipo === 'assunto'; }).map(function (x) { return x.item; })
    }
  };
}
async function carregar(mantem) {
  const dados = await api('GET', '/api/admin/contexto?idioma=pt-PT&instrumento=teclado');
  estado.material = dados.material !== false;
  estado.versaoBase = dados.versaoBase || 0;
  estado.tons = (dados.itens || []).filter(function (i) { return i.tipo === 'tonalidade'; }).length;
  var modelo = modeloDe(dados);
  if (!estado.fabrica) {
    estado.fabrica = modeloDe({ contexto: dados.padrao, painel: dados.fabrica, fabrica: dados.fabrica, comportamentoTexto: dados.comportamentoPadrao || '', itens: (dados.itens || []).map(function (i) { return Object.assign({}, i, { titulo: i.tituloBase || i.titulo, conteudo: i.conteudoBase || i.conteudo, ativo: true }); }), lixeira: { regras: [], itens: [] }, instrucoes: dados.instrucoesPadrao || '' });
  }
  estado.saved = clone(modelo);
  var local = null;
  try { local = JSON.parse(localStorage.getItem(chaveRascunho()) || 'null'); } catch (e) { local = null; }
  if (!mantem && local && local.draft) {
    estado.draft = local.draft;
    if (typeof estado.draft.comportamento !== 'string') estado.draft.comportamento = estado.saved.comportamento;
    estado.undo = local.undo || [];
    estado.remotoRascunho = local.remotoRascunho === true;
    estado.status = 'pendente';
  } else {
    estado.draft = clone(modelo);
    if (!mantem) { estado.undo = []; estado.status = 'sincronizado'; }
  }
  try {
    var ant = JSON.parse(localStorage.getItem(chaveAnterior()) || 'null');
    if (ant && ant.versaoBase === estado.versaoBase && ant.snapshot && estado.status === 'sincronizado') { estado.anterior = ant.snapshot; estado.status = 'salvo'; estado.savedAt = horaIso(); }
  } catch (e) { /* o rascunho anterior fica de lado */ }
  render();
}
async function guardar(forcar) {
  if (estado.aGuardar || !estado.draft) return;
  if (!pending() && !forcar) return;
  estado.aGuardar = true;
  renderFoot();
  var antes = clone(estado.saved);
  try {
    var r = await api('POST', '/api/admin/aplicar', pacote(forcar));
    if (estado.perfil === 'admin' && estado.remotoRascunho !== estado.remoto) {
      var ac = await api('POST', '/api/admin/acesso', { remoto: estado.remotoRascunho === true });
      estado.remoto = ac.remoto === true;
    }
    estado.versaoBase = r.versaoBase;
    estado.anterior = antes;
    estado.savedAt = horaIso(r.hora);
    estado.status = 'salvo';
    estado.undo = [];
    estado.msg = '';
    estado.erroTexto = '';
    limparLocal();
    localStorage.setItem(chaveAnterior(), JSON.stringify({ versaoBase: r.versaoBase, snapshot: antes }));
    estado.aGuardar = false;
    await carregar(true);
    estado.status = 'salvo';
    vivo(u('msg_salvo').replace('{h}', estado.savedAt));
    render();
  } catch (e) {
    estado.aGuardar = false;
    if (e && e.codigo === 'conflito') { await conflito(e); return; }
    if (e && e.codigo === 'cancelado') return;
    estado.status = 'erro';
    estado.erroTexto = (e && (e.erro || e.codigo)) ? (e.erro || u('msg_erro')) : u('msg_erro');
    guardarLocal();
    vivo(estado.erroTexto);
    render();
  }
}
async function conflito(e) {
  let guardado = '';
  try {
    const atual = await api('GET', '/api/admin/versoes/' + e.versao);
    guardado = (atual.contexto.quem || '') + '\n' + (atual.contexto.regras || []).map(function (x) { return '- ' + x.texto; }).join('\n');
  } catch (err) { guardado = ''; }
  const rascunho = ((estado.draft && estado.draft.contexto.personalidade) || '') + '\n' + ((estado.draft && estado.draft.contexto.regras) || []).map(function (x) { return '- ' + x; }).join('\n');
  abrirDialogo({
    titulo: t('conflito.titulo', { hora: horaIso(e.hora), time: horaIso(e.hora) }),
    html: '<p>' + esc(t('conflito.texto')) + '</p><p>' + esc(t('conflito.aviso_por_cima')) + '</p><div class="diff" id="diff" tabindex="-1"><div><h3>' + esc(t('conflito.guardado')) + '</h3><pre>' + esc(guardado) + '</pre></div><div><h3>' + esc(t('conflito.rascunho')) + '</h3><pre>' + esc(rascunho) + '</pre></div></div>',
    botoes: [
      { id: 'ver', rotulo: t('conflito.ver'), primario: true },
      { id: 'copiar', rotulo: t('comum.copiar') },
      { id: 'recarregar', rotulo: t('conflito.recarregar') },
      { id: 'por-cima', rotulo: t('conflito.por_cima') }
    ],
    async ao(id, fechar) {
      if (id === 'ver') { const d = document.getElementById('diff'); if (d) d.focus(); return; }
      if (id === 'copiar') { try { await navigator.clipboard.writeText(rascunho); vivo(t('comum.copiado')); } catch (err) { vivo(t('erro.geral')); } return; }
      if (id === 'recarregar') { limparLocal(); estado.undo = []; fechar(); await carregar(false); return; }
      if (id === 'por-cima') { fechar(); await guardar(true); }
    }
  });
}
async function desfazerGravacao() {
  if (!estado.anterior) { estado.msg = u('nada_desfazer'); renderFoot(); return; }
  var snap = clone(estado.anterior);
  var atuais = (estado.saved && estado.saved.repertorio && estado.saved.repertorio.assuntos) || [];
  atuais.forEach(function (a) {
    if (snap.repertorio.assuntos.some(function (b) { return b.id === a.id; })) return;
    snap.trash.unshift({ tipo: 'assunto', icone: 'shelf', titulo: a.titulo || u('sem_titulo'), em: new Date().toISOString(), origemLista: 'aula', id: a.id, item: { tipo: 'topico', id: a.id, titulo: a.titulo || u('sem_titulo'), conteudo: a.conteudo || ' ', origem: a.origem === 'criado' ? 'personalizado' : 'material', ativo: false, em: new Date().toISOString() } });
  });
  estado.draft = clone(snap);
  try {
    var r = await api('POST', '/api/admin/aplicar', pacote(true));
    estado.versaoBase = r.versaoBase;
    estado.anterior = null;
    localStorage.removeItem(chaveAnterior());
    estado.status = 'sincronizado';
    estado.msg = u('desfeito_gravacao');
    estado.aGuardar = false;
    await carregar(true);
    estado.status = 'sincronizado';
    estado.msg = u('desfeito_gravacao');
    vivo(estado.msg);
    render();
  } catch (e) {
    estado.status = 'erro';
    estado.erroTexto = (e && e.erro) || u('msg_erro');
    render();
  }
}
function undo() {
  if (estado.undo.length) { estado.draft = estado.undo.pop(); estado.msg = u('desfeito_edicao'); refresh(); render(true); vivo(estado.msg); return; }
  if (estado.anterior) { desfazerGravacao(); return; }
  estado.msg = u('nada_desfazer'); renderFoot();
}
function resetSec(sec) {
  if (!estado.fabrica) return;
  change(function () {
    if (sec === 'comportamento') estado.draft.comportamento = estado.fabrica.comportamento;
    if (sec === 'contexto') estado.draft.contexto = clone(estado.fabrica.contexto);
    if (sec === 'capacidade') estado.draft.capacidade = clone(estado.fabrica.capacidade);
    if (sec === 'avancado') estado.draft.avancado = clone(estado.fabrica.avancado);
    if (sec === 'repertorio') {
      estado.draft.repertorio.assuntos.forEach(function (a) {
        if (a.origem === 'criado') return;
        a.titulo = a.tituloBase || a.titulo;
        a.conteudo = a.conteudoBase || a.conteudo;
        a.estado = 'ar';
        a.quando = '';
      });
      var criados = estado.draft.repertorio.assuntos.filter(function (a) { return a.origem === 'criado'; });
      estado.draft.repertorio.assuntos = estado.draft.repertorio.assuntos.filter(function (a) { return a.origem !== 'criado'; });
      criados.forEach(function (a) { if (!a.novo) delItem(a); });
    }
  });
  vivo(u('original_pendente'));
}
function delItem(a) {
  estado.draft.trash.unshift({ tipo: 'assunto', icone: 'shelf', titulo: a.titulo || u('sem_titulo'), em: new Date().toISOString(), origemLista: 'aula', id: a.id, item: { tipo: 'topico', id: a.id, titulo: a.titulo || u('sem_titulo'), conteudo: a.conteudo || ' ', origem: a.origem === 'criado' ? 'personalizado' : 'material', ativo: a.estado === 'ar', em: new Date().toISOString() } });
}
async function ai(key) {
  estado.ai[key] = 'load';
  render(true);
  try {
    var r = await api('POST', '/api/admin/sugerir', { pedido: 'Secção ' + key + '. Texto atual: ' + JSON.stringify(estado.draft).slice(0, 1500) });
    estado.ai[key] = r.proposta;
  } catch (e) {
    estado.ai[key] = { erro: (e && e.erro) || u('ai_falhou') };
  }
  render(true);
}
function aiUse(key) {
  var t = estado.ai[key];
  if (typeof t !== 'string') return;
  change(function () {
    if (key === 'pg-avancado') estado.draft.avancado.instrucoes = t;
    else if (key === 'pg-repertorio' || key === 'repertorio') {
      estado.draft.repertorio.assuntos.push({ id: 'n' + Date.now(), titulo: t.split('\n')[0].slice(0, 120), conteudo: t, estado: 'fora', quando: '', novo: true, origem: 'criado' });
      estado.repSel = estado.draft.repertorio.assuntos.length - 1;
    }
    delete estado.ai[key];
  });
}
function simRun() {
  estado.sim.open = true; estado.sim.done = false; render(true);
  var seq = ['pergunta', 'comportamento', 'repertorio', 'fala'], i = 0;
  var tick = function () {
    document.querySelectorAll('.passa').forEach(function (e) { e.classList.remove('passa'); });
    if (i >= seq.length) { estado.sim.done = true; render(true); vivo(u('sim_fim')); return; }
    var n = document.querySelector('[data-node="' + seq[i] + '"]');
    if (n) n.classList.add('passa');
    var es = document.getElementById('sim-estado');
    if (es) es.textContent = u('a_passar') + (n ? (n.querySelector('h3,b') || {}).textContent || '' : '');
    i++; setTimeout(tick, 420);
  };
  tick();
}
function move(path, i, dir) {
  var a = getP(estado.draft, path), j = i + dir;
  if (j < 0 || j >= a.length) return;
  change(function () {
    var x = a[i]; a[i] = a[j]; a[j] = x;
    if (path === 'contexto.regras') { var ids = estado.draft.contexto.ids; var id = ids[i]; ids[i] = ids[j]; ids[j] = id; }
  });
}
function del(path, i) {
  change(function () {
    if (path === 'repertorio.assuntos') {
      var a = estado.draft.repertorio.assuntos.splice(i, 1)[0];
      if (!a.novo && (a.titulo || a.conteudo)) delItem(a);
      if (estado.repSel >= estado.draft.repertorio.assuntos.length) estado.repSel = Math.max(0, estado.draft.repertorio.assuntos.length - 1);
    } else {
      var arr = getP(estado.draft, path);
      var v = arr.splice(i, 1)[0];
      if (v && String(v).trim()) {
        var tocar = path.indexOf('capacidade') === 0;
        estado.draft.trash.unshift({ tipo: 'regra', icone: tocar ? 'keys' : 'user', titulo: v, em: new Date().toISOString(), origemLista: tocar ? 'tocar' : 'aula', id: path === 'contexto.regras' ? (estado.draft.contexto.ids[i] || '') : '', valor: v });
        if (path === 'contexto.regras') estado.draft.contexto.ids.splice(i, 1);
      } else if (path === 'contexto.regras') estado.draft.contexto.ids.splice(i, 1);
    }
  });
  vivo(u('enviado_lixo'));
}
async function abrirHist() {
  estado.hist = true;
  renderOverlay();
  try {
    var r = await api('GET', '/api/admin/versoes');
    estado.versoes = r.versoes || [];
  } catch (e) { vivo(u('carregar_hist')); }
  renderOverlay();
}
function lerFicheiro(file) {
  return new Promise(function (ok, falha) {
    var r = new FileReader();
    r.onload = function () {
      var s = String(r.result || '');
      var i = s.indexOf(',');
      ok(i >= 0 ? s.slice(i + 1) : '');
    };
    r.onerror = function () { falha(new Error('ler')); };
    r.readAsDataURL(file);
  });
}
function estudar() {
  abrirDialogo({
    titulo: u('estudar_t'),
    formulario: true,
    foco: '#estudar-file',
    html: '<p>' + u('estudar_d') + '</p><div class="field"><label for="estudar-file">' + u('estudar_ficheiro') + '</label><input id="estudar-file" type="file" accept=".pdf,.doc,.docx,.txt,.md,.html,audio/*,.mp3,.wav,.m4a,.ogg"></div><div class="field"><label for="estudar-url">' + u('estudar_url') + '</label><input id="estudar-url" type="url" placeholder="https://"></div>',
    async ao(id, fechar) {
      if (id !== 'ok') { fechar(); return; }
      var file = document.getElementById('estudar-file').files[0];
      var url = document.getElementById('estudar-url').value.trim();
      if (!file && !url) return;
      var corpo = { url: url };
      if (file) {
        corpo.nome = file.name;
        corpo.mime = file.type || '';
        corpo.base64 = await lerFicheiro(file);
      }
      fechar();
      try {
        var r = await api('POST', '/api/admin/estudar', corpo);
        change(function () {
          estado.draft.repertorio.assuntos.unshift({ id: 'n' + Date.now(), titulo: r.titulo, conteudo: r.conteudo, estado: 'ar', quando: '', novo: true, origem: 'criado', tituloBase: '', conteudoBase: '' });
          estado.repSel = 0;
          estado.repAberto = true;
          estado.repFilter = 'todos';
          estado.repQuery = '';
          estado.view = 'repertorio';
        });
        vivo(u('estudar_ok'));
      } catch (e) {
        vivo((e && e.erro) || u('estudar_erro'));
      }
    }
  });
}
function zerarMemoria() {
  abrirDialogo({
    titulo: u('zerar_t'),
    texto: u('zerar_d'),
    confirmar: u('zerar'),
    destrutivo: true,
    async ao(id, fechar) {
      fechar();
      if (id !== 'ok') return;
      try {
        await api('POST', '/api/admin/memoria/zerar', {});
        vivo(u('zerar_ok'));
      } catch (e) {
        vivo((e && e.erro) || u('zerar_erro'));
      }
    }
  });
}
function ir(para) {
  estado.view = vistaDe(para);
  if (location.hash !== '#' + estado.view) history.replaceState(null, '', '#' + estado.view);
  estado.sel = null;
  estado.foco = null;
  estado.repAberto = false;
  render();
  var c = document.getElementById('content');
  if (c) c.focus();
}
document.body.addEventListener('click', function (ev) {
  var b = ev.target.closest('[data-act],[data-view]');
  if (!b || !estado.draft) return;
  var a = b.getAttribute('data-act') || 'nav', v = b.getAttribute('data-view'), k = b.getAttribute('data-key'), i = +b.getAttribute('data-i'), p = b.getAttribute('data-path');
  if (a === 'nav') { ir(v); return; }
  if (a === 'foco') { estado.foco = k; render(true); return; }
  if (a === 'open') { estado.view = 'mapa'; estado.sel = k; if (k === 'pergunta') estado.sim.open = true; render(true); return; }
  if (a === 'close-panel') { estado.sel = null; render(true); return; }
  if (a === 'sim-open') { estado.sim.open = true; render(true); return; }
  if (a === 'sim-close') { estado.sim.open = false; estado.sim.done = false; render(true); return; }
  if (a === 'sim-run') { simRun(); return; }
  if (a === 'up') { move(p, i, -1); return; }
  if (a === 'down') { move(p, i, 1); return; }
  if (a === 'del') { del(p, i); return; }
  if (a === 'add') { var inp = document.querySelector('[data-new="' + p + '"]'); if (inp && inp.value.trim()) { var val = inp.value.trim(); change(function () { getP(estado.draft, p).push(val); if (p === 'contexto.regras') estado.draft.contexto.ids.push(''); }); } return; }
  if (a === 'ai') { ai(k); return; }
  if (a === 'ai-use') { aiUse(k); return; }
  if (a === 'ai-dismiss') { delete estado.ai[k]; render(true); return; }
  if (a === 'save') { guardar(false); return; }
  if (a === 'undo') { undo(); return; }
  if (a === 'discard') { estado.draft = clone(estado.saved); estado.undo = []; estado.remotoRascunho = estado.remoto; estado.status = 'sincronizado'; estado.msg = u('descartado'); limparLocal(); render(true); return; }
  if (a === 'reset') { resetSec(b.getAttribute('data-sec')); return; }
  if (a === 'hist-open') { abrirHist(); return; }
  if (a === 'hist-close') { estado.hist = false; renderOverlay(); return; }
  if (a === 'hist-filter') { estado.histFilter = b.getAttribute('data-f'); renderOverlay(); return; }
  if (a === 'hist-restore') { reporVersao(b.getAttribute('data-i')); return; }
  if (a === 'restore') {
    change(function () {
      var x = estado.draft.trash.splice(i, 1)[0];
      if (x.tipo === 'assunto' && x.item) estado.draft.repertorio.assuntos.push({ id: x.item.id, titulo: x.item.titulo, conteudo: x.item.conteudo, estado: x.item.ativo ? 'ar' : 'fora', quando: '', novo: false, origem: x.item.origem === 'personalizado' ? 'criado' : 'material', tituloBase: x.item.titulo, conteudoBase: x.item.conteudo });
      else {
        var linha = String(x.valor || x.titulo || '').trim();
        if (linha) estado.draft.comportamento = (estado.draft.comportamento ? estado.draft.comportamento.replace(/\s+$/, '') + '\n' : '') + linha;
      }
    });
    vivo(u('restaurado'));
    return;
  }
  if (a === 'empty') { estado.dlg = 'empty'; renderOverlay(); return; }
  if (a === 'dlg-close') { estado.dlg = null; renderOverlay(); return; }
  if (a === 'empty-ok') { estado.dlg = null; change(function () { estado.draft.trash = []; }); return; }
  if (a === 'rep-sel') { estado.repSel = i; estado.repAberto = true; render(true); return; }
  if (a === 'rep-toggle') { change(function () { var s = estado.draft.repertorio.assuntos[i]; s.estado = s.estado === 'ar' ? 'fora' : 'ar'; }); return; }
  if (a === 'rep-filter') { estado.repFilter = b.getAttribute('data-f'); render(true); return; }
  if (a === 'estudar') { estudar(); return; }
  if (a === 'zerar-memoria') { zerarMemoria(); return; }
  if (a === 'rep-new') {
    change(function () {
      estado.draft.repertorio.assuntos.push({ id: 'n' + Date.now(), titulo: '', conteudo: '', estado: 'fora', quando: '', novo: true, origem: 'criado', tituloBase: '', conteudoBase: '' });
      estado.repSel = estado.draft.repertorio.assuntos.length - 1;
      estado.repAberto = true;
      estado.repFilter = 'todos'; estado.repQuery = '';
    });
    return;
  }
  if (a === 'repor-teste') {
    abrirDialogo({ titulo: u('repor_t'), texto: u('repor_d'), confirmar: u('repor_teste'), destrutivo: true, async ao(id, fechar) { fechar(); if (id !== 'ok') return; try { await api('POST', '/api/admin/teste/repor', {}); vivo(u('repor_ok')); } catch (e) { vivo((e && e.erro) || u('msg_erro')); } } });
  }
});
document.body.addEventListener('input', function (ev) {
  var t = ev.target;
  if (!estado.draft) return;
  if (t.hasAttribute('data-bind')) {
    if (!estado.typing) pushUndo();
    clearTimeout(estado.typing);
    estado.typing = setTimeout(function () { estado.typing = null; }, 900);
    var bruto = t.value;
    if (t.getAttribute('data-bind').indexOf('estado') >= 0 && (bruto === 'ar' || bruto === 'fora')) setP(estado.draft, t.getAttribute('data-bind'), bruto);
    else setP(estado.draft, t.getAttribute('data-bind'), bruto);
    estado.msg = ''; refresh();
    if (t.classList.contains('auto')) { t.style.height = 'auto'; t.style.height = Math.max(44, t.scrollHeight + 3) + 'px'; }
    if (estado.view === 'avancado') { var p = document.getElementById('preview'); if (p) p.innerHTML = renderPreview(); }
  } else if (t.hasAttribute('data-num')) {
    if (!estado.typing) pushUndo();
    clearTimeout(estado.typing);
    estado.typing = setTimeout(function () { estado.typing = null; }, 900);
    var pth = t.getAttribute('data-num');
    setP(estado.draft, pth, +t.value);
    var o = document.querySelector('[data-out="' + pth + '"]');
    var fmt = pth.indexOf('maxNotas') >= 0 ? fmtNotas : pth.indexOf('duracao') >= 0 ? fmtDur : fmtMem;
    if (o) o.textContent = fmt(+t.value);
    refresh();
    var prev = document.getElementById('preview'); if (prev) prev.innerHTML = renderPreview();
  } else if (t.hasAttribute('data-simq')) estado.sim.q = t.value;
  else if (t.hasAttribute('data-prevq')) {
    estado.prevQ = t.value;
    var pos = t.selectionStart;
    var prev2 = document.getElementById('preview');
    if (prev2) prev2.innerHTML = renderPreview();
    var campo = document.getElementById('prev-q');
    if (campo) { campo.focus(); try { campo.setSelectionRange(pos, pos); } catch (err) { /* o campo volta ao fim */ } }
  }
  else if (t.hasAttribute('data-ai')) estado.ai[t.getAttribute('data-ai')] = t.value;
  else if (t.hasAttribute('data-repq')) { estado.repQuery = t.value; render(true); var r = document.getElementById('rep-q'); if (r) { r.focus(); r.setSelectionRange(r.value.length, r.value.length); } }
  else if (t.hasAttribute('data-nome')) estado.nomeAlvo = { id: t.getAttribute('data-nome'), nome: t.value };
});
document.body.addEventListener('change', function (ev) {
  var t = ev.target;
  if (!estado.draft) return;
  if (t.hasAttribute('data-bool')) {
    var path = t.getAttribute('data-bool'), v = t.checked;
    if (path === 'remotoRascunho') { estado.remotoRascunho = v; refresh(); render(true); return; }
    change(function () { setP(estado.draft, path, v); });
  }
  if (t.hasAttribute('data-radio')) { var p2 = t.getAttribute('data-radio'), v2 = t.value; change(function () { setP(estado.draft, p2, isNaN(+v2) ? v2 : (p2.indexOf('max') >= 0 ? +v2 : v2)); }); }
  if (t.hasAttribute('data-nome')) {
    api('POST', '/api/admin/versoes/' + t.getAttribute('data-nome') + '/nome', { nome: t.value }).then(function () { vivo(u('nome_ok')); }).catch(function (e) { vivo((e && e.erro) || u('msg_erro')); });
  }
});
document.body.addEventListener('submit', function (ev) {
  if (ev.target.id !== 'form-senha') return;
  ev.preventDefault();
  var atual = document.getElementById('senha-atual-admin').value;
  var nova = document.getElementById('senha-nova-admin').value;
  if (nova.length < 8) { vivo(u('senha_curta')); return; }
  api('POST', '/api/admin/senhas', { alvo: 'admin', atual: atual, nova: nova }).then(function () { location.reload(); }).catch(function (e) { vivo((e && e.erro) || t('login.erro')); });
});
document.addEventListener('keydown', function (ev) {
  if (ev.key === 'Escape') { if (estado.dlg) { estado.dlg = null; renderOverlay(); } else if (estado.hist) { estado.hist = false; renderOverlay(); } else if (estado.sel) { estado.sel = null; render(true); } }
});
async function reporVersao(id) {
  try {
    var v = await api('GET', '/api/admin/versoes/' + id);
    var basePainel = v.painel || { jeito: '', manual: '', quando: {}, capacidade: estado.fabrica.capacidade, avancado: estado.fabrica.avancado };
    var modelo = modeloDe({ contexto: v.contexto, painel: basePainel, fabrica: basePainel, itens: v.itens || [], lixeira: v.lixeira || { regras: [], itens: [] }, instrucoes: v.instrucoes || '' });
    estado.hist = false;
    change(function () { estado.draft = modelo; });
    vivo(u('original_pendente'));
  } catch (e) { vivo((e && e.erro) || u('carregar_hist')); }
}
function aplicarIdioma() {
  document.documentElement.lang = idioma === 'en' ? 'en' : 'pt-PT';
  document.title = t('app.titulo');
  document.getElementById('login-titulo').textContent = t('login.titulo');
  document.getElementById('login-etiqueta').textContent = t('login.senha');
  document.getElementById('entrar').textContent = t('login.entrar');
  document.getElementById('login-ajuda').textContent = t('login.ajuda');
  document.getElementById('voltar-login').textContent = t('nav.maestro');
  document.getElementById('palavra').setAttribute('aria-label', t('login.senha'));
  var botoes = document.querySelectorAll('[data-acao="idioma"]');
  botoes.forEach(function (b) { b.setAttribute('aria-pressed', String(b.getAttribute('data-valor') === idioma)); });
  document.getElementById('sair').textContent = u('sair');
  document.getElementById('quem-e').textContent = estado.perfil === 'teste' ? u('teste') : u('admin');
  if (estado.draft) render();
}
document.getElementById('form-login').addEventListener('submit', async function (ev) {
  ev.preventDefault();
  var botao = document.getElementById('entrar'), erro = document.getElementById('login-erro');
  botao.textContent = t('login.a_entrar');
  erro.textContent = '';
  try {
    var r = await api('POST', '/api/admin/entrar', { palavraPasse: document.getElementById('palavra').value });
    estado.perfil = r.perfil;
    document.getElementById('login').hidden = true;
    document.getElementById('app').hidden = false;
    var eu = await api('GET', '/api/admin/eu');
    estado.remoto = eu.remoto === true;
    estado.remotoRascunho = estado.remoto;
    estado.perfil = eu.perfil;
    aplicarIdioma();
    var hash = (location.hash || '#mapa').replace('#', '');
    estado.view = vistaDe(hash);
    await carregar(false);
  } catch (e) {
    erro.textContent = e.codigo === 'bloqueio' ? t('login.bloqueio', { s: e.segundos }) : e.codigo === 'rede' ? t('login.rede') : t('login.erro');
  }
  botao.textContent = t('login.entrar');
});
document.getElementById('sair').addEventListener('click', function () {
  var sair = async function () { await api('POST', '/api/admin/sair', {}); location.href = '/admin'; };
  if (pending()) abrirDialogo({ titulo: u('sair_t'), texto: u('sair_d'), confirmar: u('sair_sim'), destrutivo: true, ao: function (id, fechar) { fechar(); if (id === 'ok') sair(); } });
  else sair();
});
document.body.addEventListener('click', function (ev) {
  var b = ev.target.closest('[data-acao="idioma"]');
  if (!b) return;
  idioma = b.getAttribute('data-valor') === 'en' ? 'en' : 'pt-PT';
  localStorage.setItem('maestro-admin-idioma', idioma);
  aplicarIdioma();
});
aplicarIdioma();
api('GET', '/api/admin/eu').then(async function (eu) {
  estado.perfil = eu.perfil;
  estado.remoto = eu.remoto === true;
  estado.remotoRascunho = estado.remoto;
  document.getElementById('login').hidden = true;
  document.getElementById('app').hidden = false;
  aplicarIdioma();
  var hash = (location.hash || '#mapa').replace('#', '');
  estado.view = vistaDe(hash);
  await carregar(false);
}).catch(function () { aplicarIdioma(); });
