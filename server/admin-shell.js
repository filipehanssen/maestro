function t(chave, vars) {
  const pt = CHAVES['pt-PT'] && CHAVES['pt-PT'][chave];
  const atual = CHAVES[idioma] && CHAVES[idioma][chave];
  let s = atual || pt;
  if (!s) {
    console.warn('Tradução em falta: ' + chave);
    s = String(chave).includes('.') ? '' : String(chave);
  }
  if (vars) for (const k of Object.keys(vars)) s = s.split('{' + k + '}').join(String(vars[k]));
  return s;
}
async function api(metodo, caminho, corpo, extra) {
  const op = { method: metodo, headers: { Accept: 'application/json' }, credentials: 'same-origin' };
  if (corpo !== undefined) {
    op.headers['Content-Type'] = 'application/json';
    op.body = JSON.stringify(corpo);
  }
  let res;
  try { res = await fetch(caminho, op); }
  catch { throw { codigo: 'rede' }; }
  const texto = await res.text();
  let dados = {};
  try { dados = texto ? JSON.parse(texto) : {}; } catch { dados = { ok: false, codigo: 'json' }; }
  if (res.status === 401 && caminho !== '/api/admin/entrar') {
    if (estado.perfil && extra !== 'retry') {
      await reentrar();
      return api(metodo, caminho, corpo, 'retry');
    }
    throw { codigo: 'sem_sessao' };
  }
  if (res.status === 409) throw dados;
  if (!res.ok) throw dados.codigo ? dados : { codigo: 'geral', erro: dados.erro };
  return dados;
}
function reentrar() {
  return new Promise((resolve, reject) => {
    const perfilAntes = estado.perfil;
    abrirDialogo({
      titulo: t('sessao.expirada_titulo'),
      formulario: true,
      html: '<p>' + esc(t('sessao.expirada_texto')) + '</p><div class="campo"><label for="reentrada">' + esc(t('login.senha')) + '</label><input id="reentrada" type="password" autocomplete="current-password"></div><p class="erro" id="reentrada-erro"></p>',
      botoes: [
        { id: 'cancelar', rotulo: t('comum.cancelar') },
        { id: 'ok', rotulo: t('login.entrar'), primario: true }
      ],
      foco: '#reentrada',
      async ao(id, fechar) {
        if (id !== 'ok') { fechar(); reject({ codigo: 'cancelado' }); return; }
        const palavra = document.getElementById('reentrada').value;
        try {
          const r = await api('POST', '/api/admin/entrar', { palavraPasse: palavra }, true);
          fechar();
          if (r.perfil !== perfilAntes) {
            limparLocal();
            estado.perfil = r.perfil;
            await carregar(false);
            reject({ codigo: 'perfil' });
            return;
          }
          resolve();
        } catch (e) {
          const erro = document.getElementById('reentrada-erro');
          if (erro) erro.textContent = e.codigo === 'bloqueio' ? t('login.bloqueio', { s: e.segundos }) : e.codigo === 'rede' ? t('login.rede') : t('login.erro');
        }
      }
    });
  });
}
function abrirDialogo(op) {
  const fundo = document.getElementById('dialogo');
  const caixa = document.getElementById('dialogo-caixa');
  fundo.hidden = false;
  const botoes = op.botoes || [
    { id: 'cancelar', rotulo: t('comum.cancelar') },
    { id: 'ok', rotulo: op.confirmar || t('comum.confirmar'), primario: !op.destrutivo, perigo: !!op.destrutivo }
  ];
  const botoesHtml = '<div class="acoes">' + botoes.map((b) => '<button type="' + (op.formulario && b.id === 'ok' ? 'submit' : 'button') + '" class="' + (b.perigo ? 'perigo' : b.primario ? 'primario' : '') + '" data-dlg="' + b.id + '">' + esc(b.rotulo) + '</button>').join('') + '</div>';
  const miolo = (op.html || '<p>' + esc(op.texto || '') + '</p>') + botoesHtml;
  caixa.innerHTML = '<h2 id="dlg-titulo">' + esc(op.titulo) + '</h2>' + (op.formulario ? '<form id="dlg-form">' + miolo + '</form>' : miolo);
  caixa.setAttribute('aria-labelledby', 'dlg-titulo');
  let fechado = false;
  function fechar() { if (fechado) return; fechado = true; fundo.hidden = true; caixa.innerHTML = ''; }
  caixa.onclick = function (ev) {
    const b = ev.target.closest('[data-dlg]');
    if (!b) return;
    ev.preventDefault();
    Promise.resolve(op.ao(b.getAttribute('data-dlg'), fechar)).catch(function () {});
  };
  const foco = op.foco ? caixa.querySelector(op.foco) : caixa.querySelector('button, input, textarea');
  if (foco) foco.focus();
}
