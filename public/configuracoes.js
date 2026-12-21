(function () {
  'use strict';
  const $ = s => document.querySelector(s);
  const esc = v => String(v == null ? '' : v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const QN = { FG: 'Fortune Geral', EV: 'Produção Evolute' };
  let EU = null, LISTA = [], editando = null, PERFIS = [];
  const pnome = id => (PERFIS.find(x => x.id === id) || { nome: id === 'admin' ? 'Administrador' : 'Usuário' }).nome;
  const podeEu = a => EU && (EU.papel === 'admin' || (EU.perm && EU.perm.acoes.includes(a)));

  async function api(method, url, data) {
    const r = await fetch(url, { method, credentials: 'same-origin', headers: { 'Content-Type': 'application/json' }, body: data !== undefined ? JSON.stringify(data) : undefined });
    if (r.status === 401) { location.href = '/login'; throw new Error('Sessão expirada'); }
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.erro || 'Erro ' + r.status);
    return j;
  }

  /* ----- minha conta: nome, cargo, WhatsApp e foto ----- */
  let fotoNova; // undefined = sem mudança, null = tirar, string = nova
  const inic = n => String(n || '').trim().split(/\s+/).slice(0, 2).map(x => x[0] || '').join('').toUpperCase() || '?';
  function desenhaAv() {
    const src = fotoNova || (fotoNova === undefined && EU.fotoV ? '/foto/' + encodeURIComponent(EU.login) + '?v=' + EU.fotoV : '');
    $('#avEu').innerHTML = src ? '<img src="' + esc(src) + '" alt="Sua foto">' : esc(inic($('#fPerfil').nome.value || EU.nome));
    $('#tirarFoto').hidden = !src;
  }
  function preencheConta() { const f = $('#fPerfil'); f.nome.value = EU.nome || ''; f.cargo.value = EU.cargo || ''; f.telefone.value = EU.telefone || ''; fotoNova = undefined; desenhaAv(); }
  // escolher a foto abre o "Ajustar foto" (arrastar, zoom, círculo), igual ao CRM
  $('#fPerfil').foto.addEventListener('change', async ev => {
    const arq = ev.target.files[0]; ev.target.value = ''; if (!arq) return; const m = $('#mPerfil'); m.className = 'msg'; m.textContent = '';
    if (!/^image\/(jpeg|png|webp)$/.test(arq.type)) { m.className = 'msg err'; m.textContent = 'Use uma foto JPG, PNG ou WEBP.'; return; }
    try { const url = await window.FotoAjuste(await createImageBitmap(arq)); if (!url) return; fotoNova = url; desenhaAv(); m.textContent = 'Foto ajustada. Clique em Salvar meu perfil.'; }
    catch (e) { m.className = 'msg err'; m.textContent = 'Não consegui abrir essa imagem.'; }
  });
  $('#tirarFoto').onclick = () => { fotoNova = null; desenhaAv(); };
  $('#fPerfil').addEventListener('submit', async ev => {
    ev.preventDefault(); const f = ev.target, m = $('#mPerfil'); m.className = 'msg'; m.textContent = '';
    const d = { nome: f.nome.value, cargo: f.cargo.value, telefone: f.telefone.value }; if (fotoNova !== undefined) d.foto = fotoNova;
    try { const u = await api('PUT', '/api/eu', d); Object.assign(EU, { nome: u.nome, cargo: u.cargo, telefone: u.telefone, fotoV: u.fotoV }); preencheConta(); const me = document.querySelector('.side .me'); if (me) { const n = window.Casca.me(EU, true); n.style.marginTop = 'auto'; me.replaceWith(n); } m.textContent = 'Perfil salvo.'; }
    catch (e) { m.className = 'msg err'; m.textContent = e.message; }
  });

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
      '<td>' + (u.papel === 'admin' ? '<span class="pill adm">Administrador</span>' : '<span class="pill' + (u.papel !== 'usuario' ? ' ger' : '') + '">' + esc(pnome(u.papel)) + '</span>') + '</td>' +
      '<td>' + u.quadros.map(q => '<span class="pill">' + esc(QN[q] || q) + '</span>').join('') + '</td>' +
      '<td>' + (u.pendente ? '<span class="pill warn">Aguardando aprovação</span>' : !u.ativo ? '<span class="pill off">Bloqueado</span>' : u.convitePendente ? '<span class="pill warn" title="Ainda não criou a senha pelo convite">Convite pendente</span>' : u.origem === 'crm' ? '<span class="pill ok" title="Entra com o e-mail e a senha do CRM">Ativo · login do CRM</span>' : u.semSenha ? '<span class="pill warn">Sem senha</span>' : '<span class="pill ok">Ativo</span>') + '</td>' +
      '<td class="acao">' + (u.pendente ? '<select data-ap-papel="' + esc(u.login) + '" aria-label="Categoria de ' + esc(u.nome) + '"><option value="">Escolha a categoria…</option>' + PERFIS.filter(p => p.id !== 'admin').map(p => '<option value="' + esc(p.id) + '">' + esc(p.nome) + '</option>').join('') + '</select> <button type="button" class="pri" data-ap="' + esc(u.login) + '">Aprovar</button> <button type="button" data-rc="' + esc(u.login) + '">Recusar</button></td></tr>' : '<button type="button" data-ed="' + esc(u.login) + '">Editar</button>' +
      (u.ativo && !eu && u.origem !== 'crm' ? ' <button type="button" data-cv="' + esc(u.login) + '">' + 'Mandar link de senha' + '</button>' : '') + '</td></tr>');
  }
  async function carregarLinks() { if (!$('#tbL')) return;
    $('#lkPapel').innerHTML = PERFIS.filter(p => p.id !== 'admin').map(p => '<option value="' + esc(p.id) + '">' + esc(p.nome) + '</option>').join('');
    let L = []; try { L = (await api('GET', '/api/links-cadastro')).links; } catch (e) {}
    $('#tbL').innerHTML = L.length ? L.map(x => '<tr><td><b>' + esc(pnome(x.papel)) + '</b></td><td><code style="font-size:12px;word-break:break-all">' + esc(x.link) + '</code></td><td>' + (x.usos || 0) + '</td><td class="acao">' +
      '<button type="button" data-lc="' + esc(x.link) + '">Copiar</button> <a class="btn-arq" style="text-decoration:none;color:inherit" target="_blank" rel="noopener" href="' + esc(waLink('', 'Olá! Para entrar no sistema de produção do Grupo RMB, abra este link e crie o seu e-mail e senha: ' + x.link)) + '">WhatsApp</a> <button type="button" data-ld="' + esc(x.token) + '">Desligar</button></td></tr>').join('')
      : '<tr><td colspan="4" class="note">Nenhum link ligado.</td></tr>';
    $('#tbL').querySelectorAll('[data-lc]').forEach(b => b.onclick = async () => { try { await navigator.clipboard.writeText(b.dataset.lc); b.textContent = 'Copiado'; } catch (e) { prompt('Copie o link:', b.dataset.lc); } });
    $('#tbL').querySelectorAll('[data-ld]').forEach(b => b.onclick = async () => { if (!confirm('Desligar este link? Quem já se cadastrou continua com acesso; o link para de funcionar.')) return; try { await api('DELETE', '/api/links-cadastro/' + encodeURIComponent(b.dataset.ld)); } catch (e) { alert(e.message); } });
  }
  async function carregar() {
    try {
      const j = await api('GET', '/api/usuarios'); LISTA = j.usuarios.sort((a, b) => (b.pendente ? 1 : 0) - (a.pendente ? 1 : 0)); if (j.perfis) { PERFIS = j.perfis; opcoesPerfil(); desenhaPerfis(); }
      $('#tbU').innerHTML = LISTA.map(linha).join('') || '<tr><td colspan="6" class="note">Nenhum usuário.</td></tr>';
      $('#tbU').querySelectorAll('[data-ed]').forEach(b => b.onclick = () => abrir(LISTA.find(u => u.login === b.dataset.ed)));
      $('#tbU').querySelectorAll('[data-ap]').forEach(b => b.onclick = async () => { const papel = $('#tbU').querySelector('[data-ap-papel="' + b.dataset.ap + '"]').value; if (!papel) { alert('Escolha a categoria antes de aprovar.'); return; } try { await api('POST', '/api/usuarios/' + encodeURIComponent(b.dataset.ap) + '/aprovar', { papel }); carregar(); } catch (e) { alert(e.message); } });
      $('#tbU').querySelectorAll('[data-rc]').forEach(b => b.onclick = async () => { if (!confirm('Recusar o cadastro de ' + b.dataset.rc + '? O pedido é apagado.')) return; try { await api('DELETE', '/api/usuarios/' + encodeURIComponent(b.dataset.rc)); carregar(); } catch (e) { alert(e.message); } });
      $('#tbU').querySelectorAll('[data-cv]').forEach(b => b.onclick = () => acesso(LISTA.find(u => u.login === b.dataset.cv)));
    } catch (e) { $('#tbU').innerHTML = '<tr><td colspan="6" class="note">' + esc(e.message) + '</td></tr>'; }
  }
  function abrir(u) {
    editando = u || null; const f = $('#fU'); f.reset(); $('#mU').textContent = '';
    $('#dlgT').textContent = u ? 'Editar ' + u.nome : 'Novo usuário';
    f.login.disabled = !!u; f.login.value = u ? u.login : '';
    f.nome.value = u ? u.nome : ''; f.papel.value = u ? u.papel : 'usuario';
    f.querySelectorAll('[name=q]').forEach(c => { c.checked = u ? u.quadros.includes(c.value) : true; });
    f.quadroGrupo.checked = !!(u && u.sistemas && u.sistemas.quadro); f.centralGrupo.checked = !u || !u.sistemas || u.sistemas.central !== false; $('#lQuadro').hidden = true; $('#lQuadro').hidden = !!(u && u.origem === 'crm');
    f.ativo.checked = u ? u.ativo : true; f.telefone.value = u ? fone(u.telefone) : '';
    $('#fsAcesso').hidden = !!u; f.acesso.value = 'convite'; modo();
    $('#lSenha').textContent = u ? 'Nova senha (deixe vazio para manter)' : 'Senha provisória (8+ caracteres)';
    $('#btnExcluir').hidden = !u || u.login === EU.login;
    $('#dlg').showModal(); (u ? f.nome : f.nome).focus();
  }
  $('#btnNovo').onclick = () => abrir(null);
  function opcoesPerfil() {
    const sel = $('#fU').papel, v = sel.value;
    sel.innerHTML = PERFIS.map(p => '<option value="' + esc(p.id) + '">' + esc(p.nome) + (p.id === 'admin' ? ' (vê e edita tudo)' : '') + '</option>').join('');
    if (PERFIS.some(p => p.id === v)) sel.value = v;
  }

  /* ----- perfis de acesso (categorias) ----- */
  const P = window.Perm; const ACN = Object.fromEntries(P.ACOES.map(a => [a[0], a[1]])); const ABN = Object.fromEntries(P.TABS.map(t => [t[0], t[1]]));
  let editP = null;
  function desenhaPerfis() {
    $('#tbP').innerHTML = PERFIS.map(p => {
      const n = LISTA.filter(u => u.papel === p.id).length;
      const abas = p.abas == null ? 'Todas' : p.abas.filter(a => ABN[a]).map(a => ABN[a]).join(', ');
      return '<tr><td><b>' + esc(p.nome) + '</b>' + (p.fixo ? ' <span class="note">(fixo)</span>' : p.base ? ' <span class="note">(padrão de novos usuários)</span>' : '') + '</td><td>' + esc(abas) + '</td><td>' + (p.id === 'admin' ? 'Tudo, inclusive usuários e perfis' : (p.acoes.map(a => esc(ACN[a] || a)).join(', ') || '<span class="note">Só consulta</span>')) + '</td><td>' + n + '</td><td class="acao">' + (p.fixo ? '' : '<button type="button" data-pe="' + esc(p.id) + '">Editar</button>') + '</td></tr>';
    }).join('');
    $('#tbP').querySelectorAll('[data-pe]').forEach(b => b.onclick = () => abrirP(PERFIS.find(p => p.id === b.dataset.pe)));
  }
  function abrirP(p) {
    editP = p || null; const f = $('#fP'); f.reset(); $('#mP').textContent = '';
    $('#dlgPT').textContent = p ? 'Perfil ' + p.nome : 'Novo perfil';
    f.nome.value = p ? p.nome : '';
    const ac = p ? p.acoes : [];
    $('#pAcoes').innerHTML = P.ACOES.map(([k, n, d]) => '<label class="ck"><input type="checkbox" data-ac="' + k + '"' + (ac.includes(k) ? ' checked' : '') + '><span>' + esc(n) + '<small>' + esc(d) + '</small></span></label>').join('');
    let sec = '', h = '';
    for (const [k, n, g] of P.TABS) { if (g !== sec) { sec = g; h += '<div class="sec">' + (g === 'op' ? 'Operação' : 'Análise') + '</div>'; } h += '<label class="ck"><input type="checkbox" data-ab="' + k + '"' + (!p || p.abas == null || p.abas.includes(k) || k === 'como' ? ' checked' : '') + (k === 'como' ? ' disabled' : '') + '> ' + esc(n) + '</label>'; }
    $('#pAbas').innerHTML = h;
    const todas = $('#pTodas'); todas.checked = !p || p.abas == null; const sync = () => $('#pAbas').classList.toggle('off', todas.checked); todas.onchange = sync; sync();
    $('#btnExcluirP').hidden = !p || p.base;
    $('#dlgP').showModal(); f.nome.focus();
  }
  $('#btnNovoP').onclick = () => abrirP(null);
  $('#dlgPX').onclick = () => $('#dlgP').close();
  $('#fP').addEventListener('submit', async ev => {
    ev.preventDefault(); const f = ev.target, m = $('#mP'); m.textContent = '';
    const d = { nome: f.nome.value, acoes: [...document.querySelectorAll('#pAcoes [data-ac]:checked')].map(c => c.dataset.ac), abas: $('#pTodas').checked ? null : [...document.querySelectorAll('#pAbas [data-ab]:checked')].map(c => c.dataset.ab) };
    if (d.abas && !d.abas.filter(a => a !== 'como').length) { m.textContent = 'Marque pelo menos uma aba.'; return; }
    $('#btnSalvarP').disabled = true;
    try { if (editP) await api('PUT', '/api/perfis/' + encodeURIComponent(editP.id), d); else await api('POST', '/api/perfis', d); $('#dlgP').close(); await carregar(); }
    catch (e) { m.textContent = e.message; }
    $('#btnSalvarP').disabled = false;
  });
  $('#btnExcluirP').onclick = async () => {
    if (!editP) return; const b = $('#btnExcluirP');
    if (b.dataset.conf !== '1') { b.dataset.conf = '1'; b.textContent = 'Clique de novo para confirmar'; setTimeout(() => { b.dataset.conf = ''; b.textContent = 'Excluir perfil'; }, 4000); return; }
    try { await api('DELETE', '/api/perfis/' + encodeURIComponent(editP.id)); $('#dlgP').close(); await carregar(); }
    catch (e) { $('#mP').textContent = e.message; }
    b.dataset.conf = ''; b.textContent = 'Excluir perfil';
  };
  // convite (padrão) ou senha provisória, como no CRM
  function modo() {
    const f = $('#fU'), conv = !editando && f.acesso.value === 'convite';
    $('#wSenha').hidden = conv; f.senha.required = !editando && !conv; if (conv) f.senha.value = '';
  }
  $('#fU').querySelectorAll('[name=acesso]').forEach(r => r.onchange = modo);
  $('#dlgX').onclick = () => $('#dlg').close();
  $('#fU').addEventListener('submit', async ev => {
    ev.preventDefault(); const f = ev.target, m = $('#mU'); m.textContent = '';
    const d = { nome: f.nome.value, papel: f.papel.value, quadros: [...f.querySelectorAll('[name=q]:checked')].map(c => c.value), ativo: f.ativo.checked, };
    if (!d.quadros.length) { m.textContent = 'Marque pelo menos um quadro.'; return; }
    if (f.senha.value) d.senha = f.senha.value;
    d.telefone = f.telefone.value;
    $('#btnSalvar').disabled = true;
    try {
      if (editando) await api('PUT', '/api/usuarios/' + encodeURIComponent(editando.login), d);
      else { d.login = f.login.value; const r = await api('POST', '/api/usuarios', d); cartao(r, !!d.senha); }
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

  /* ----- acesso por WhatsApp (igual ao CRM Grupo RMB) ----- */
  const fone = t => { const d = String(t || '').replace(/\D/g, ''); return d.length === 11 ? '(' + d.slice(0, 2) + ') ' + d.slice(2, 7) + '-' + d.slice(7) : d.length === 10 ? '(' + d.slice(0, 2) + ') ' + d.slice(2, 6) + '-' + d.slice(6) : d; };
  const waLink = (tel, txt) => { let d = String(tel || '').replace(/\D/g, ''); if (d && d.length <= 11) d = '55' + d; return 'https://wa.me/' + d + '?text=' + encodeURIComponent(txt); };
  function cartao(u, comSenha) {
    const nome = String(u.nome || u.login).split(' ')[0];
    const link = u.convite ? u.convite.link : u.site + '/login';
    const recado = u.convite
      ? 'Olá, ' + nome + '! Seu acesso à Central de Produção do Grupo RMB está pronto. Abra o link e crie a sua senha. Depois é só entrar com o usuário ' + u.login + ' e essa senha: ' + link
      : 'Olá, ' + nome + '! Seu acesso à Central de Produção do Grupo RMB está pronto. Entre em ' + link + ' com o usuário ' + u.login + (comSenha ? ' e a senha provisória que eu te passar.' : '.');
    const c = $('#convite');
    c.innerHTML = '<h2>' + (u.convite ? 'Convite de ' : 'Acesso de ') + esc(u.nome) + '</h2>' +
      (u.convite && u.convite.email === 'enviado' ? '<p class="note"><b>O link também foi por e-mail para ' + esc(u.login) + '.</b></p>' : u.convite && u.convite.email === 'falhou' ? '<p class="note">Não consegui mandar o link por e-mail. Mande pelo WhatsApp.</p>' : '') +
      '<p class="note">' + (u.convite ? 'Mande o link para a pessoa pelo WhatsApp. Ela abre, cria a própria senha e já entra. O link vale ' + u.convite.dias + ' dias e funciona uma vez. Ele não aparece de novo: se perder, toque de novo em “Mandar link de senha”.' : 'Mande o endereço e o usuário pela WhatsApp. A senha provisória, passe separado.') + '</p>' +
      '<div class="convite-link"><input readonly id="conviteLink" aria-label="Link"><button type="button" id="btnCopiar">Copiar link</button><a class="btn-wa" target="_blank" rel="noopener" id="btnWa">' +
      '<svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 2a10 10 0 0 0-8.6 15.1L2 22l5-1.3A10 10 0 1 0 12 2zm0 18.2a8.2 8.2 0 0 1-4.2-1.2l-.3-.2-3 .8.8-2.9-.2-.3A8.2 8.2 0 1 1 12 20.2zm4.5-6.1c-.2-.1-1.5-.7-1.7-.8-.2-.1-.4-.1-.6.1l-.8 1c-.1.2-.3.2-.5.1a6.7 6.7 0 0 1-3.3-2.9c-.2-.4.3-.4.8-1.3.1-.2 0-.3 0-.4l-.8-1.8c-.2-.5-.4-.4-.6-.4h-.5a1 1 0 0 0-.7.3 3 3 0 0 0-.9 2.2 5.2 5.2 0 0 0 1.1 2.8 11.9 11.9 0 0 0 4.6 4c1.7.7 2.4.8 3.2.7.5-.1 1.5-.6 1.8-1.2.2-.6.2-1.1.1-1.2l-.4-.2z"/></svg>' +
      (u.telefone ? 'Mandar para ' + esc(fone(u.telefone)) : 'Mandar pelo WhatsApp') + '</a></div>';
    c.querySelector('#conviteLink').value = link;
    c.querySelector('#btnWa').href = waLink(u.telefone, recado);
    c.querySelector('#btnCopiar').onclick = async () => { try { await navigator.clipboard.writeText(link); } catch (e) { c.querySelector('#conviteLink').select(); document.execCommand('copy'); } c.querySelector('#btnCopiar').textContent = 'Copiado'; };
    c.hidden = false; c.scrollIntoView({ block: 'nearest' });
  }
  async function acesso(u) {
    try {
      // 17/12 (Ronaldo): sempre um link para a pessoa criar a senha do usuário que JÁ EXISTE (não cria outro);
      // a senha antiga continua valendo até o link ser usado
      cartao(await api('POST', '/api/usuarios/' + encodeURIComponent(u.login) + '/convite', {}));
      await carregar();
    } catch (e) { alert(e.message); }
  }

  /* ----- e-mail (Resend): avisos e teste ----- */
  const fE = $('#fEmail');
  for (let h = 5; h <= 20; h++) fE.hora.insertAdjacentHTML('beforeend', '<option value="' + h + '">' + h + 'h</option>');
  function preencheEmail(j) {
    $('#emStatus').textContent = j.ligado ? 'Envio ligado. Os e-mails saem de ' + j.remetente + '.' : 'Envio desligado: falta a chave do Resend (RESEND_API_KEY) no Railway. Você pode deixar tudo configurado aqui.';
    fE.para.value = (j.config.para || []).join(', '); fE.resumo.checked = !!j.config.resumo; fE.hora.value = String(j.config.hora || 7); fE.cadastro.checked = j.config.cadastro !== false;
  }
  async function carregaEmail() { try { preencheEmail(await api('GET', '/api/email')); } catch (e) { $('#emStatus').textContent = e.message; } }
  const aviso = (el, txt, erro) => { el.className = 'msg' + (erro ? ' err' : ''); el.textContent = txt; };
  fE.addEventListener('submit', async ev => {
    ev.preventDefault();
    try { preencheEmail(await api('PUT', '/api/email', { para: fE.para.value, resumo: fE.resumo.checked, hora: fE.hora.value, cadastro: fE.cadastro.checked })); aviso($('#mEmail'), 'Salvo.'); }
    catch (e) { aviso($('#mEmail'), e.message, true); }
  });
  $('#btnResumoAgora').onclick = async () => {
    aviso($('#mEmail'), 'Enviando…');
    try { await api('POST', '/api/email/resumo', {}); aviso($('#mEmail'), 'Resumo enviado para a lista.'); } catch (e) { aviso($('#mEmail'), e.message, true); }
  };
  $('#fTeste').addEventListener('submit', async ev => {
    ev.preventDefault(); aviso($('#mTeste'), 'Enviando…');
    try { await api('POST', '/api/email/teste', { para: ev.target.para.value }); aviso($('#mTeste'), 'Enviado. Confira a caixa de entrada (e o spam).'); } catch (e) { aviso($('#mTeste'), e.message, true); }
  });

  /* ----- tela de entrada: recados ----- */
  let REC = [];
  const hoje = () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' });
  const dBR = d => d ? d.split('-').reverse().join('/') : '';
  const TIPO = { recado: 'Recado', aviso: 'Aviso importante', parabens: 'Parabéns' };
  function situacao(r) { const h = hoje(); return r.fim && r.fim < h ? '<span class="pill">Encerrado</span>' : r.inicio && r.inicio > h ? '<span class="pill warn">Agendado</span>' : '<span class="pill ok">No ar</span>'; }
  function desenhaRec() {
    $('#tbRec').innerHTML = REC.map((r, i) => '<tr><td><span class="pill">' + esc(TIPO[r.tipo] || 'Recado') + '</span> <b>' + esc(r.titulo) + '</b>' + (r.mensagem ? '<br><span class="note">' + esc(r.mensagem) + '</span>' : '') + '</td><td>' + (r.inicio || r.fim ? esc((dBR(r.inicio) || 'já') + ' até ' + (dBR(r.fim) || 'sem fim')) : 'Sempre') + '</td><td>' + situacao(r) + '</td><td class="acao"><button type="button" data-rr="' + i + '">Tirar</button></td></tr>').join('') || '<tr><td colspan="4" class="note">Nenhum recado. A tela de entrada mostra só os alertas da produção.</td></tr>';
    $('#tbRec').querySelectorAll('[data-rr]').forEach(b => b.onclick = async () => { const bk = REC.slice(); REC.splice(+b.dataset.rr, 1); try { await salvaRec(); } catch (e) { REC = bk; alert(e.message); } desenhaRec(); });
  }
  const salvaRec = () => api('PUT', '/api/db/entrada/recados', { lista: REC, em: Date.now(), por: EU.nome });
  async function carregaRec() { try { const j = await api('GET', '/api/db/entrada/recados'); REC = (j.data && j.data.lista) || []; } catch (e) { REC = []; } desenhaRec(); }
  $('#fRec').addEventListener('submit', async ev => {
    ev.preventDefault(); const f = ev.target, m = $('#mRec'); m.className = 'msg'; m.textContent = '';
    if (f.inicio.value && f.fim.value && f.fim.value < f.inicio.value) { m.className = 'msg err'; m.textContent = 'A data final é antes da inicial.'; return; }
    const r = { tipo: f.tipo.value, titulo: f.titulo.value.trim(), mensagem: f.mensagem.value.trim(), inicio: f.inicio.value, fim: f.fim.value, autor: EU.nome, em: Date.now() };
    REC.unshift(r);
    try { await salvaRec(); f.reset(); m.textContent = 'Recado publicado na tela de entrada.'; } catch (e) { REC.shift(); m.className = 'msg err'; m.textContent = e.message; }
    desenhaRec();
  });

  /* ----- equipe da produção ----- */
  const SEC = Object.entries((window.PainelModel && window.PainelModel.SECTOR_N) || {}).filter(([k]) => k !== 'ND');
  let EQ = null;
  const lst = v => String(v || '').split(',').map(x => x.trim()).filter(Boolean);
  function grupoHtml(g, i) {
    return '<div class="gr" data-i="' + i + '"><label>Setor<input data-f="nome" value="' + esc(g.nome) + '"></label><label>Responsáveis<input data-f="resp" value="' + esc(g.resp.join(', ')) + '"></label><label>Apoio (se precisar)<input data-f="apoio" value="' + esc(g.apoio.join(', ')) + '"></label><button type="button" class="danger" data-rm="' + i + '">Remover setor</button>' +
      '<div class="tec"><span class="note">Técnicas deste setor:</span>' + SEC.map(([k, n]) => '<label><input type="checkbox" data-t="' + k + '"' + (g.setores.includes(k) ? ' checked' : '') + '> ' + esc(n) + '</label>').join('') + '</div></div>';
  }
  function lerTela() {
    return { grupos: [...document.querySelectorAll('#grupos .gr')].map((d, i) => ({ id: (EQ.grupos[i] && EQ.grupos[i].id) || 'g' + Date.now() + i, nome: d.querySelector('[data-f=nome]').value.trim(), resp: lst(d.querySelector('[data-f=resp]').value), apoio: lst(d.querySelector('[data-f=apoio]').value), setores: [...d.querySelectorAll('[data-t]:checked')].map(c => c.dataset.t) })).filter(g => g.nome),
      ajudantes: lst($('#eqAjud').value), estoque: lst($('#eqEst').value), gerente: lst($('#eqGer').value), contasEstoque: lst($('#eqContasEst').value) };
  }
  function desenhaEquipe() {
    $('#grupos').innerHTML = EQ.grupos.map(grupoHtml).join('');
    $('#eqAjud').value = EQ.ajudantes.join(', '); $('#eqEst').value = EQ.estoque.join(', '); $('#eqGer').value = EQ.gerente.join(', '); $('#eqContasEst').value = EQ.contasEstoque.join(', ');
    $('#grupos').querySelectorAll('[data-rm]').forEach(b => b.onclick = () => { EQ = lerTela(); EQ.grupos.splice(+b.dataset.rm, 1); desenhaEquipe(); });
    // técnica marcada num setor sai dos outros (cada técnica tem um setor só)
    $('#grupos').querySelectorAll('[data-t]').forEach(cb => cb.onchange = () => {
      if (!cb.checked) return; const m = $('#mEquipe'); const meu = cb.closest('.gr');
      $('#grupos').querySelectorAll('[data-t="' + cb.dataset.t + '"]').forEach(o => { if (o !== cb && o.checked) { o.checked = false; m.className = 'msg'; m.textContent = SEC.find(x => x[0] === cb.dataset.t)[1] + ' saiu de "' + o.closest('.gr').querySelector('[data-f=nome]').value + '" e foi para "' + meu.querySelector('[data-f=nome]').value + '". Clique em Salvar equipe.'; } });
    });
  }
  async function carregaEquipe() {
    try { const d = await api('GET', '/api/db/equipe/config'); EQ = window.Equipe.valida(d.exists ? d.data : null); } catch (e) { EQ = window.Equipe.valida(null); }
    desenhaEquipe();
  }
  $('#btnGrupo').onclick = () => {
    EQ = lerTela(); EQ.grupos.push({ id: 'g' + Date.now(), nome: 'Novo setor', setores: [], resp: [], apoio: [] }); desenhaEquipe();
    const nv = $('#grupos .gr:last-child'); nv.classList.add('novo'); nv.scrollIntoView({ behavior: 'smooth', block: 'center' });
    const inp = nv.querySelector('[data-f=nome]'); inp.focus(); inp.select();
    const m = $('#mEquipe'); m.className = 'msg'; m.textContent = 'Setor novo adicionado no fim da lista. Dê o nome, os responsáveis e marque as técnicas; depois clique em Salvar equipe.';
  };
  $('#btnEquipe').onclick = async () => {
    const m = $('#mEquipe'); m.className = 'msg'; m.textContent = '';
    const v = lerTela(); const dup = {}; v.grupos.forEach(g => g.setores.forEach(t => { dup[t] = (dup[t] || 0) + 1; }));
    const rep = Object.keys(dup).filter(k => dup[k] > 1);
    if (rep.length) { m.className = 'msg err'; m.textContent = 'Cada técnica só pode estar em um setor: ' + rep.map(k => window.PainelModel.SECTOR_N[k]).join(', '); return; }
    try { await api('PUT', '/api/db/equipe/config', Object.assign(v, { em: Date.now(), por: EU.nome })); EQ = window.Equipe.valida(v); m.textContent = 'Equipe salva. Recarregue o painel para ver.'; }
    catch (e) { m.className = 'msg err'; m.textContent = e.message; }
  };

  /* ----- início ----- */
  (async () => {
    try { EU = await api('GET', '/api/eu'); } catch (e) { return; }
    const C = window.Casca;
    $('#meBox').replaceWith(C.me(EU, false)); document.querySelector('.side .me').style.marginTop = 'auto';
    $('#topoAcoes').appendChild(C.temaBtn()); $('#navCfg').appendChild(C.temaItem());
    $('#navPainel').innerHTML = C.ic(C.I.painel) + '<span>Painel da produção</span>';
    $('#navUsuarios').innerHTML = C.ic(C.I.usuarios) + '<span>Usuários</span>';
    $('#navEquipe').innerHTML = C.ic(C.I.equipe) + '<span>Equipe da produção</span>';
    $('#navEntrada').innerHTML = C.ic('<path d="M3 11v2a1 1 0 0 0 1 1h3l5 4V6L7 10H4a1 1 0 0 0-1 1zM16 8a5 5 0 0 1 0 8"/>') + '<span>Recados do login</span>';
    $('#navTrello').innerHTML = C.ic('<rect x="3" y="4" width="5" height="16" rx="1.5"/><rect x="10" y="4" width="5" height="11" rx="1.5"/><rect x="17" y="4" width="4" height="7" rx="1.5"/>') + '<span>Trello Grupo</span>'; $('#navTrello').hidden = !(EU.sistemas && EU.sistemas.quadro);
    $('#navSistemas').innerHTML = C.ic('<rect x="3" y="4" width="5" height="16" rx="1.5"/><rect x="10" y="4" width="5" height="11" rx="1.5"/><rect x="17" y="4" width="4" height="7" rx="1.5"/>') + '<span>Trocar de sistema</span>';
    $('#navConta').innerHTML = C.ic(C.I.conta) + '<span>Minha conta</span>';
    // cada item do menu abre só a sua parte (antes era uma página comprida e o clique não levava ao lugar certo)
    const marca = () => {
      const ok = h => h && $(h) && !$(h).hidden && document.querySelector('#navCfg a[href="' + h + '"]');
      const alvo = ok(location.hash) ? location.hash : EU.papel === 'admin' ? '#usuarios' : '#conta';
      document.querySelectorAll('#navCfg a').forEach(a => a.classList.toggle('on', a.getAttribute('href') === alvo));
      document.querySelectorAll('main section.panel').forEach(s => s.classList.toggle('fora', s.id !== 'convite' && '#' + s.id !== alvo));
      window.scrollTo(0, 0);
    };
    window.addEventListener('hashchange', marca);
    $('#navPerfis').innerHTML = C.ic('<path d="M12 3l8 4v5c0 5-3.5 8-8 9-4.5-1-8-4-8-9V7z"/><path d="m9 12 2 2 4-4"/>') + '<span>Perfis de acesso</span>';
    preencheConta();
    $('#contaInfo').textContent = 'Logado como ' + EU.nome + ' (' + EU.login + ') · Perfil: ' + (EU.papel === 'admin' ? 'Administrador' : (EU.perm && EU.perm.nome) || 'Usuário') + ' · Quadros: ' + EU.quadros.map(q => QN[q] || q).join(', ');
    $('#navEmail').innerHTML = C.ic('<rect x="3" y="5" width="18" height="14" rx="2"/><path d="m3 7 9 6 9-6"/>') + '<span>E-mail</span>';
    if (EU.papel === 'admin') { $('#email').hidden = false; $('#navEmail').hidden = false; carregaEmail(); }
    if (EU.papel === 'admin') { $('#usuarios').hidden = false; $('#navUsuarios').hidden = false; $('#perfis').hidden = false; $('#navPerfis').hidden = false; carregar(); }
    if (podeEu('equipe')) { $('#equipe').hidden = false; $('#navEquipe').hidden = false; carregaEquipe(); }
    if (podeEu('recados')) { $('#entrada').hidden = false; $('#navEntrada').hidden = false; carregaRec(); }
    marca();
  })();
})();
