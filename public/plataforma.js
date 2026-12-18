/*
 * Ponte entre o painel (escrito para rodar como artifact no claude.ai) e o servidor próprio.
 * Recria window.claude.use('mcp' | 'db' | 'downloads') falando com /api/*,
 * para que app.js, model.js e plano.js continuem praticamente iguais ao artifact.
 */
(function () {
  'use strict';
  window.PLATAFORMA = true;
  const EU = window.USUARIO || null; // injetado pelo servidor no index.html

  // permissões que valem antes do app.js começar
  try {
    if (EU) {
      // outra pessoa entrou neste navegador: descarta a última leitura guardada aqui
      if (localStorage.getItem('cp.ultimoUsuario') !== EU.login) { localStorage.removeItem('painel.raw'); localStorage.setItem('cp.ultimoUsuario', EU.login); }
      // quem vê um quadro só fica preso na visão dele
      if (EU.quadros && EU.quadros.length === 1) {
        localStorage.setItem('painel.visao', JSON.stringify(EU.quadros[0]));
        const st = document.createElement('style'); st.textContent = '#views{display:none!important}'; document.head.appendChild(st);
      }
    }
  } catch (e) { }

  async function api(method, url, data) {
    const r = await fetch(url, { method, credentials: 'same-origin', headers: data !== undefined ? { 'Content-Type': 'application/json' } : {}, body: data !== undefined ? JSON.stringify(data) : undefined });
    if (r.status === 401) { location.href = '/login'; throw Object.assign(new Error('Sessão expirada'), { code: 'sessao' }); }
    let j = null; try { j = await r.json(); } catch (e) { }
    return { status: r.status, ok: r.ok, body: j };
  }

  const mcp = {
    async callTool(server, tool, input) {
      const r = await api('POST', '/api/mcp', { server, tool, input });
      if (r.ok && r.body && 'payload' in r.body) return { payload: r.body.payload };
      const e = (r.body && r.body.error) || { code: 'tool_error', message: 'HTTP ' + r.status };
      const err = new Error((e.code === 'rate_limited' ? '429 ' : '') + (e.message || e.code));
      err.code = e.code; err.retryable = !!e.retryable; err.retryAfterMs = e.retryAfterMs || 0;
      throw err;
    }
  };

  const db = {
    doc(p) {
      return {
        async get() { const r = await api('GET', '/api/db/' + p); if (!r.ok) throw new Error('db ' + r.status); const d = r.body || {}; return { exists: !!d.exists, data: () => d.data }; },
        async set(v) { const r = await api('PUT', '/api/db/' + p, v); if (!r.ok) throw new Error('db ' + r.status); }
      };
    }
  };

  const downloads = {
    async save({ filename, data }) {
      const blob = data instanceof Blob ? data : new Blob([data], { type: /\.csv$/i.test(filename) ? 'text/csv;charset=utf-8' : 'application/octet-stream' });
      const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = filename || 'arquivo';
      document.body.appendChild(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 1000);
    }
  };

  const svc = { mcp, db, downloads };
  window.claude = { use: name => svc[name] ? Promise.resolve(svc[name]) : Promise.reject(new Error('indisponível: ' + name)) };

  // menu de administração, usuário logado e modo dia/noite (visual do CRM)
  document.addEventListener('DOMContentLoaded', () => {
    const foot = document.getElementById('status'); if (!foot || !EU || !window.Casca) return;
    const C = window.Casca, tabs = document.getElementById('tabs');
    const g = document.createElement('p'); g.className = 'grupo'; g.textContent = EU.papel === 'admin' ? 'Administração' : 'Conta';
    const nav = document.createElement('nav'); nav.className = 'adm'; nav.setAttribute('aria-label', 'Administração');
    nav.innerHTML = EU.papel === 'admin'
      ? '<a href="/configuracoes#usuarios">' + C.ic(C.I.usuarios) + '<span>Usuários</span></a><a href="/configuracoes#equipe">' + C.ic(C.I.equipe) + '<span>Equipe da produção</span></a><a href="/configuracoes#entrada">' + C.ic('<path d="M3 11v2a1 1 0 0 0 1 1h3l5 4V6L7 10H4a1 1 0 0 0-1 1zM16 8a5 5 0 0 1 0 8"/>') + '<span>Recados do login</span></a><a href="/configuracoes#conta">' + C.ic(C.I.config) + '<span>Configurações</span></a>'
      : ((EU.perm && EU.perm.acoes.includes('equipe')) ? '<a href="/configuracoes#equipe">' + C.ic(C.I.equipe) + '<span>Equipe da produção</span></a>' : '') +
        ((EU.perm && EU.perm.acoes.includes('recados')) ? '<a href="/configuracoes#entrada">' + C.ic('<path d="M3 11v2a1 1 0 0 0 1 1h3l5 4V6L7 10H4a1 1 0 0 0-1 1zM16 8a5 5 0 0 1 0 8"/>') + '<span>Recados do login</span></a>' : '') +
        '<a href="/configuracoes#conta">' + C.ic(C.I.conta) + '<span>Minha conta</span></a>';
    nav.appendChild(C.temaItem());
    if (tabs) { tabs.after(g); g.after(nav); }
    // caminho fixo para o Trello Grupo (quadro próprio), no topo do menu, para quem tem a chave ligada
    if (tabs && EU.sistemas && EU.sistemas.quadro) {
      const gq = document.createElement('p'); gq.className = 'grupo'; gq.textContent = 'Grupo RMB';
      const nq = document.createElement('nav'); nq.className = 'adm'; nq.setAttribute('aria-label', 'Sistemas do Grupo RMB');
      nq.innerHTML = '<a href="/ir/quadro" id="lnkTrelloGrupo">' + C.ic('<rect x="3" y="4" width="5" height="16" rx="1.5"/><rect x="10" y="4" width="5" height="11" rx="1.5"/><rect x="17" y="4" width="4" height="7" rx="1.5"/>') + '<span>Trello Grupo</span></a>';
      const antes = tabs.previousElementSibling && tabs.previousElementSibling.classList.contains('grupo') ? tabs.previousElementSibling : tabs;
      antes.before(gq); gq.after(nq);
    }
    foot.after(C.me(EU));
    const rel = document.getElementById('btnRel'); if (rel) rel.before(C.temaBtn());
  });
})();
