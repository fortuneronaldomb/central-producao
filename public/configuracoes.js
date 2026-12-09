(function () {
  'use strict';
  const $ = s => document.querySelector(s);
  const esc = v => String(v == null ? '' : v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const QN = { FG: 'Fortune Geral', EV: 'Produção Evolute' };
  let EU = null, LISTA = [], editando = null;

  async function api(method, url, data) {
    const r = await fetch(url, { method, credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: data !== undefined ? JSON.stringify(data) : undefined });
    if (r.status === 401) { location.href = '/login'; throw new Error('Sessão expirada'); }
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.erro || 'Erro ' + r.status);
    return j;
  }

  /* ----- minha conta ----- */
  $('#fSenha').addEventListener('submit', async ev => {
    ev.preventDefault(); const f = ev.target, m = $('#mSenha'); m.className = 'msg'; m.textContent = '';
    if (f.nova.value !== f.nova2.value) { m.className = 'msg err'; m.textContent = 'As senhas novas não conferem.'; return; }
    try { await api('POST', '/api/minha-senha', { atual: f.atual.value, nova: f.nova.value }); f.reset(); m.textContent = 'Senha trocada. As outras sessões abertas com a senha antiga foram encerradas.'; }
    catch (e) { m.className = 'msg err'; m.textContent = e.message; }
  });

  /* ----- usuários ----- */
  function linha(u) {
    const eu = u.login === EU.login;
    return '<tr><td><b>' + esc(u.nome) + '</b>' + (eu ? ' <span class="note">(você)</span>' : '') + '</td><td>' + esc(u.login) + '</td>' +
      '<td>' + (u.papel === 'admin' ? '<span class="pill adm">Administrador</span>' : '<span class="pill">Usuário</span>') + '</td>' +
      '<td>' + u.quadros.map(q => '<span class="pill">' + esc(QN[q] || q) + '</span>').join('') + '</td>' +
      '<td>' + (u.ativo ? 'Ativo' : '<span class="pill off">Bloqueado</span>') + '</td>' +
      '<td><button type="button" data-ed="' + esc(u.login) + '">Editar</button></td></tr>';
  }
  async function carregar() {
    try {
      const j = await api('GET', '/api/usuarios'); LISTA = j.usuarios;
      $('#tbU').innerHTML = LISTA.map(linha).join('') || '<tr><td colspan="6" class="note">Nenhum usuário.</td></tr>';
      $('#tbU').querySelectorAll('[data-ed]').forEach(b => b.onclick = () => abrir(LISTA.find(u => u.login === b.dataset.ed)));
    } catch (e) { $('#tbU').innerHTML = '<tr><td colspan="6" class="note">' + esc(e.message) + '</td></tr>'; }
  }
  function abrir(u) {
    editando = u || null; const f = $('#fU'); f.reset(); $('#mU').textContent = '';
    $('#dlgT').textContent = u ? 'Editar ' + u.nome : 'Novo usuário';
    f.login.disabled = !!u; f.login.value = u ? u.login : '';
    f.nome.value = u ? u.nome : ''; f.papel.value = u ? u.papel : 'usuario';
    f.querySelectorAll('[name=q]').forEach(c => { c.checked = u ? u.quadros.includes(c.value) : true; });
    f.ativo.checked = u ? u.ativo : true;
    f.senha.required = !u; $('#lSenha').textContent = u ? 'Nova senha (deixe vazio para manter)' : 'Senha inicial';
    $('#btnExcluir').hidden = !u || u.login === EU.login;
    $('#dlg').showModal(); (u ? f.nome : f.nome).focus();
  }
  $('#btnNovo').onclick = () => abrir(null);
  $('#dlgX').onclick = () => $('#dlg').close();
  $('#fU').addEventListener('submit', async ev => {
    ev.preventDefault(); const f = ev.target, m = $('#mU'); m.textContent = '';
    const d = { nome: f.nome.value, papel: f.papel.value, quadros: [...f.querySelectorAll('[name=q]:checked')].map(c => c.value), ativo: f.ativo.checked };
    if (!d.quadros.length) { m.textContent = 'Marque pelo menos um quadro.'; return; }
    if (f.senha.value) d.senha = f.senha.value;
    $('#btnSalvar').disabled = true;
    try {
      if (editando) await api('PUT', '/api/usuarios/' + encodeURIComponent(editando.login), d);
      else { d.login = f.login.value; await api('POST', '/api/usuarios', d); }
      $('#dlg').close(); await carregar();
    } catch (e) { m.textContent = e.message; }
    $('#btnSalvar').disabled = false;
  });
  $('#btnExcluir').onclick = async () => {
    if (!editando) return; const m = $('#mU');
    const b = $('#btnExcluir');
    if (b.dataset.conf !== '1') { b.dataset.conf = '1'; b.textContent = 'Clique de novo para confirmar'; setTimeout(() => { b.dataset.conf = ''; b.textContent = 'Excluir usuário'; }, 4000); return; }
    try { await api('DELETE', '/api/usuarios/' + encodeURIComponent(editando.login)); $('#dlg').close(); await carregar(); }
    catch (e) { m.textContent = e.message; }
    b.dataset.conf = ''; b.textContent = 'Excluir usuário';
  };

  /* ----- início ----- */
  (async () => {
    try { EU = await api('GET', '/api/eu'); } catch (e) { return; }
    $('#quem').textContent = EU.nome;
    $('#contaInfo').textContent = 'Logado como ' + EU.nome + ' (' + EU.login + ') · ' + (EU.papel === 'admin' ? 'Administrador' : 'Usuário') + ' · Quadros: ' + EU.quadros.map(q => QN[q] || q).join(', ');
    if (EU.papel === 'admin') { $('#usuarios').hidden = false; $('#navUsuarios').hidden = false; carregar(); }
  })();
})();
