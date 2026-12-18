/* Partes comuns às telas da Central no visual do CRM Grupo RMB: modo dia/noite, bloco do usuário e menu de administração. */
(function () {
  'use strict';
  const T = 'cp_tema';
  // sem escolha salva, segue o aparelho (celular/PC no modo escuro abre no modo noite)
  const escuro = () => !!(window.matchMedia && matchMedia('(prefers-color-scheme: dark)').matches);
  const aplica = t => { document.documentElement.dataset.tema = (t || (escuro() ? 'noite' : 'dia')) === 'noite' ? 'noite' : 'dia'; document.querySelectorAll('.tema-item .tema-nome').forEach(x => { x.textContent = document.documentElement.dataset.tema === 'noite' ? 'Modo dia' : 'Modo noite'; }); };
  aplica(localStorage.getItem(T));
  const trocar = () => { const t = document.documentElement.dataset.tema === 'noite' ? 'dia' : 'noite'; localStorage.setItem(T, t); aplica(t); };
  const ic = d => '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">' + d + '</svg>';
  const I = {
    config: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>',
    usuarios: '<circle cx="9" cy="8" r="3.5"/><circle cx="17" cy="9" r="2.5"/><path d="M2 20c.8-3.5 3.4-5 7-5s6.2 1.5 7 5M16 14.5c2.8 0 4.8 1.4 5.5 4"/>',
    equipe: '<path d="M17 9h2a2 2 0 0 1 2 2v9l-3.5-2.5H11a2 2 0 0 1-2-2V15"/><path d="M3 4h11a2 2 0 0 1 2 2v6a2 2 0 0 1-2 2H7l-4 3z"/>',
    conta: '<circle cx="12" cy="8" r="4"/><path d="M4 21c1-4 4-6 8-6s7 2 8 6"/>',
    painel: '<rect x="3" y="3" width="7" height="9" rx="1"/><rect x="14" y="3" width="7" height="5" rx="1"/><rect x="14" y="12" width="7" height="9" rx="1"/><rect x="3" y="16" width="7" height="5" rx="1"/>',
    sair: '<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9"/>',
    lua: '<path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z"/>',
    sol: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>'
  };
  const esc = v => String(v == null ? '' : v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const iniciais = n => String(n || '').trim().split(/\s+/).slice(0, 2).map(x => x[0] || '').join('').toUpperCase() || '?';
  function me(u, ativo) {
    const d = document.createElement('div'); d.className = 'me';
    d.innerHTML = '<a class="eu' + (ativo ? ' on' : '') + '" href="/configuracoes#conta" title="Minha conta"><span class="eu-av">' + (u.fotoV ? '<img src="/foto/' + encodeURIComponent(u.login) + '?v=' + u.fotoV + '" alt="">' : esc(iniciais(u.nome || u.login))) + '</span><span class="eu-txt"><b>' + esc(u.nome || u.login) + '</b><span>' + (u.cargo ? esc(u.cargo) : u.papel === 'admin' ? 'Administrador' : esc((u.perm && u.perm.nome) || 'Usuário')) + '</span></span></a>' +
      '<a class="sair" href="/sair" title="Sair" aria-label="Sair">' + ic(I.sair) + '</a>';
    return d;
  }
  function temaBtn() {
    const b = document.createElement('button'); b.type = 'button'; b.className = 'topo-ic'; b.id = 'temaBt';
    b.title = b.ariaLabel = 'Trocar entre modo dia e modo noite';
    b.innerHTML = '<span class="ic-noite">' + ic(I.lua) + '</span><span class="ic-dia">' + ic(I.sol) + '</span>';
    b.onclick = trocar;
    return b;
  }
  // item com nome no menu lateral ("Modo noite" / "Modo dia"), mais fácil de achar que o ícone do topo
  function temaItem() {
    const a = document.createElement('a'); a.href = '#'; a.className = 'tema-item'; a.setAttribute('role', 'button');
    a.innerHTML = '<span class="ic-noite">' + ic(I.lua) + '</span><span class="ic-dia">' + ic(I.sol) + '</span><span class="tema-nome"></span>';
    a.onclick = e => { e.preventDefault(); trocar(); };
    setTimeout(() => aplica(localStorage.getItem(T)), 0);
    return a;
  }
  window.Casca = { me, temaBtn, temaItem, ic, I, esc };
})();
