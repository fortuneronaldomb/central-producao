'use strict';
/*
 * Central de Produção · servidor
 * - serve o painel (pasta public/) só para usuários logados
 * - /api/mcp: lê o Trello pela API REST no lugar do conector do claude.ai
 * - /api/db: guarda a cópia compartilhada da última leitura
 * Sem dependências externas: só Node 20+.
 */
const http = require('http');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { createTrello } = require('./trello');
const { createAuth } = require('./auth');
const { createRobo } = require('./robo');
const { createStore } = require('./store');
const { createEmail, EMAIL_RE, esc } = require('./email');
const { createAvisos } = require('./avisos');

function loadEnvFile(f) {
  try { for (const line of fs.readFileSync(f, 'utf8').split(/\r?\n/)) { const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*?)\s*$/); if (m && process.env[m[1]] == null) process.env[m[1]] = m[2].replace(/^["']|["']$/g, ''); } } catch (e) { }
}

function createServer(cfg) {
  const PUB = path.join(__dirname, '..', 'public');
  const auth = createAuth({ dataDir: cfg.dataDir, secret: cfg.sessionSecret, sessionDays: cfg.sessionDays, centralSoAdmin: cfg.centralSoAdmin, linksCategoria: cfg.linksCategoria });
  const robo = createRobo(cfg.sessionSecret);
  const store = createStore(cfg.dataDir);
  const email = cfg.email || createEmail({ key: cfg.resendKey, from: cfg.emailFrom });
  const siteUrl = () => String(cfg.publicUrl || 'https://central.grupormbcrm.com.br').replace(/\/+$/, '');
  const avisos = createAvisos({ store, email, baseUrl: siteUrl, agora: cfg.agora });
  // manda o link de senha por e-mail quando o login é um e-mail (o WhatsApp continua como antes)
  async function mandarLinkSenha(login, nome, link, prazo, redefinir) {
    if (!String(login).includes('@') || !email.ligado()) return null;
    const titulo = redefinir ? 'Criar uma senha nova' : 'Seu acesso à Central de Produção';
    const h = '<p>Olá, ' + esc(nome || login) + '!</p><p>' + (redefinir ? 'Recebemos um pedido para trocar a sua senha da Central de Produção. Se não foi você, ignore este e-mail: a senha atual continua valendo.' : 'Você recebeu acesso à Central de Produção. Clique no botão para criar a sua senha e entrar.') + '</p>' +
      '<p><a href="' + esc(link) + '" style="background:#1f1d1a;color:#fff;padding:10px 16px;border-radius:8px;text-decoration:none">' + (redefinir ? 'Criar senha nova' : 'Criar minha senha') + '</a></p>' +
      '<p style="color:#6b645b;font-size:12px">O link vale ' + esc(prazo) + ' e funciona uma vez. Seu usuário é ' + esc(login) + '.</p>';
    const r = await email.enviar({ para: login, assunto: titulo, html: email.modelo(titulo, h), texto: titulo + ': ' + link + ' (vale ' + prazo + ')' });
    return r.ok ? 'enviado' : 'falhou';
  }
  const trello = cfg.trello || createTrello({ key: cfg.trelloKey, token: cfg.trelloToken, boards: cfg.boards });
  // chave do quadro no painel -> id no Trello (FG = 1º de TRELLO_BOARDS, EV = 2º)
  const BOARD_KEYS = cfg.boardKeys || { FG: (cfg.boards || [])[0] || '5ce2b1f7f1bdde76a1695e79', EV: (cfg.boards || [])[1] || '5ce2ce6eaa53978d1a1b1366' };
  const todosQuadros = u => Object.keys(BOARD_KEYS).every(k => u.quadros.includes(k));
  const ctxOf = u => ({ boards: new Set(u.quadros.map(k => BOARD_KEYS[k]).filter(Boolean)) });
  const isAdmin = u => u.papel === 'admin';
  const pode = (u, a) => isAdmin(u) || !!(u.perm && u.perm.acoes.includes(a));
  // documento gravável -> ação que libera a gravação para quem não é administrador
  const PERM_DOC = [[/^metas\/config$/, 'meta'], [/^metas\/alertas$/, 'alertas'], [/^equipe\/config$/, 'equipe'], [/^entrada\/recados$/, 'recados']];

  const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon', '.woff2': 'font/woff2' };
  const SEC = {
    'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'same-origin', 'X-Frame-Options': 'DENY',
    'Content-Security-Policy': "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; font-src 'self'; img-src 'self' data: blob:; connect-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'"
  };
  const send = (res, code, body, headers) => { res.writeHead(code, Object.assign({}, SEC, headers || {})); res.end(body); };
  const json = (res, code, obj) => send(res, code, JSON.stringify(obj), { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' });
  const cookies = req => Object.fromEntries(String(req.headers.cookie || '').split(';').map(s => s.trim().split('=')).filter(x => x[0]).map(([k, ...v]) => [k, decodeURIComponent(v.join('='))]));
  const secure = req => cfg.cookieSecure || req.headers['x-forwarded-proto'] === 'https';
  const COOKIE = 'cp_sessao';
  const setCookie = (req, val, maxAge) => COOKIE + '=' + val + '; Path=/; HttpOnly; SameSite=Lax; Max-Age=' + maxAge + (secure(req) ? '; Secure' : '');

  function body(req, limit) {
    return new Promise((resolve, reject) => {
      let n = 0; const parts = [];
      req.on('data', c => { n += c.length; if (n > limit) { reject(Object.assign(new Error('grande demais'), { status: 413 })); req.destroy(); } else parts.push(c); });
      req.on('end', () => resolve(Buffer.concat(parts).toString('utf8'))); req.on('error', reject);
    });
  }

  // limite simples de tentativas de login por IP
  const tries = new Map();
  // tela de entrada: recados do administrador e só os NÚMEROS dos alertas (sem cliente nem pedido, porque a tela é pública)
  const hojeSP = () => new Date().toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' });
  function entrada() {
    const hoje = hojeSP();
    let recados = [];
    try { const r = store.get('entrada/recados').data; recados = (r && Array.isArray(r.lista) ? r.lista : []).filter(x => x && x.titulo && (!x.inicio || x.inicio <= hoje) && (!x.fim || x.fim >= hoje)).slice(0, 6).map(x => ({ tipo: ['recado', 'aviso', 'parabens'].includes(x.tipo) ? x.tipo : 'recado', titulo: String(x.titulo).slice(0, 120), mensagem: String(x.mensagem || '').slice(0, 600), autor: String(x.autor || '').slice(0, 60), em: x.em || null })); } catch (e) { /* sem recados */ }
    let alertas = null;
    try {
      const r = store.get('resumo/atual').data;
      if (r && r.at) alertas = { at: r.at, aberto: r.aberto | 0, vencidos: r.vencidos | 0, hoje: r.hoje | 0, logo: r.logo | 0, semIniciar: (r.filas && r.filas.A) | 0, criticos: Array.isArray(r.acaoHoje) ? r.acaoHoje.filter(c => c.sev === 'critico').length : 0 };
    } catch (e) { /* sem leitura ainda */ }
    return { recados, alertas };
  }
  // endereço público para os links de convite (PUBLIC_URL tem prioridade sobre o Host do pedido)
  const baseUrl = req => (cfg.publicUrl || ((secure(req) ? 'https://' : 'http://') + String(req.headers['x-forwarded-host'] || req.headers.host || '').split(',')[0].trim())).replace(/\/+$/, '');
  const ipOf = req => String(req.headers['x-forwarded-for'] || req.socket.remoteAddress || '').split(',')[0].trim();
  function tooMany(ip) { const t = tries.get(ip); if (!t) return false; if (Date.now() - t.at > 15 * 60e3) { tries.delete(ip); return false; } return t.n >= 10; }
  function failed(ip) { const t = tries.get(ip) || { n: 0, at: Date.now() }; t.n++; tries.set(ip, t); }

  function serveFile(res, file, extra) {
    fs.readFile(file, (err, data) => {
      if (err) return send(res, 404, 'Não encontrado', { 'Content-Type': 'text/plain; charset=utf-8' });
      send(res, 200, data, Object.assign({ 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream', 'Cache-Control': 'no-cache' }, extra || {}));
    });
  }

  async function conferirCrm(d) {
    const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), 8000);
    try {
      const r = await fetch(String(cfg.crmUrl || 'https://www.grupormbcrm.com.br').replace(/\/$/, '') + '/api/sistemas/conferir', { method: 'POST', signal: ctl.signal, headers: { 'Content-Type': 'application/json', 'x-sistema-token': cfg.crmToken }, body: JSON.stringify({ sistema: 'grupo', email: String(d.login || '').trim().toLowerCase(), senha: String(d.senha || ''), codigo: String(d.codigo || '') }) });
      if (!r.ok) return { ok: false, motivo: 'fora' };
      return await r.json();
    } finally { clearTimeout(t); }
  }
  const destinoDe = u => { const s = u.sistemas || { central: true }; return s.central && s.quadro ? '/entrar' : s.quadro ? '/ir/quadro' : '/'; };
  // Passe para o Trello Grupo RMB (quadro próprio): vale 60 s, assinado com QUADRO_SSO_SECRET (o quadro confere)
  function passeQuadro(u) {
    const base = String(cfg.quadroUrl || 'https://quadro-producao-production.up.railway.app').replace(/\/$/, '');
    if (!cfg.quadroSecret) return base + '/';
    const body = Buffer.from(JSON.stringify({ l: u.login, n: u.nome, p: u.papel, o: u.origem || 'central', q: u.quadros, exp: Date.now() + 60e3, r: crypto.randomBytes(9).toString('base64url') })).toString('base64url');
    return base + '/sso?t=' + body + '.' + crypto.createHmac('sha256', cfg.quadroSecret).update(body).digest('base64url');
  }
  const srv = http.createServer(async (req, res) => {
    try {
      const url = new URL(req.url, 'http://x');
      const p = url.pathname;
      if (p === '/saude') return json(res, 200, { ok: true });
      if (p === '/favicon.ico') return serveFile(res, path.join(PUB, 'img', 'favicon.png'), { 'Content-Type': 'image/png' });
      if (/^\/img\/[a-z0-9-]+\.png$/.test(p)) return serveFile(res, path.join(PUB, p));
      if (p === '/login' && req.method === 'GET') return serveFile(res, path.join(PUB, 'login.html'));
      if (p === '/login.css' || p === '/tema-crm.css' || p === '/robo.js' || p === '/tema.js') return serveFile(res, path.join(PUB, p));
      if (p === '/api/robo' && req.method === 'GET') return json(res, 200, robo.desafio());
      if (/^\/fonts\/[a-z0-9-]+\.woff2$/.test(p)) return serveFile(res, path.join(PUB, p), { 'Cache-Control': 'public, max-age=604800' });
      if (p === '/api/entrada' && req.method === 'GET') return json(res, 200, entrada());
      if (p === '/convite' && req.method === 'GET') return serveFile(res, path.join(PUB, 'convite.html'));
      if (p === '/api/convite' && req.method === 'GET') {
        const ip = ipOf(req); if (tooMany(ip)) return json(res, 429, { erro: 'Muitas tentativas. Espere 15 minutos.' });
        const i = auth.inviteInfo(url.searchParams.get('t'));
        if (!i) { failed(ip); return json(res, 404, { erro: 'Convite inválido ou vencido. Peça um novo ao administrador.' }); }
        return json(res, 200, i);
      }
      if (p === '/api/convite' && req.method === 'POST') {
        const ip = ipOf(req); if (tooMany(ip)) return json(res, 429, { erro: 'Muitas tentativas. Espere 15 minutos.' });
        let d = {}; try { d = JSON.parse(await body(req, 10e3)); } catch (e) { return json(res, 400, { erro: 'Pedido inválido' }); }
        if (cfg.robo && !robo.confere(d.robo)) return json(res, 400, { erro: 'Marque “Não sou robô” antes de continuar.', robo: true });
        let u; try { u = auth.acceptInvite(d.t, d.senha); } catch (e) { failed(ip); return json(res, 400, { erro: e.message }); }
        console.log('convite aceito', u.login);
        res.setHeader('Set-Cookie', setCookie(req, auth.issue(u), Math.floor(auth.ttlMs / 1000)));
        return json(res, 200, { ok: true, nome: u.nome, destino: destinoDe(u) });
      }
      if (p === '/api/cadastro' && req.method === 'POST') {
        const ip = ipOf(req); if (tooMany(ip)) return json(res, 429, { erro: 'Muitas tentativas. Espere 15 minutos.' });
        let d = {}; try { d = JSON.parse(await body(req, 10e3)); } catch (e) { return json(res, 400, { erro: 'Pedido inválido' }); }
        // pedido sem link conta como tentativa (no máximo 10 por IP a cada 15 min); com link só conta se der erro,
        // porque a equipe toda se cadastra da mesma rede da fábrica
        if (cfg.robo && !robo.confere(d.robo)) return json(res, 400, { erro: 'Marque “Não sou robô” antes de continuar.', robo: true });
        if (!d.link) failed(ip);
        try {
          const r = auth.pedirAcesso(d); console.log(r.ativo ? 'cadastro pelo link' : 'cadastro pedido', r.login, r.categoria || '');
          if (r.ativo) { const u = auth.getUser(r.login); res.setHeader('Set-Cookie', setCookie(req, auth.issue(u), Math.floor(auth.ttlMs / 1000))); return json(res, 200, { ok: true, ativo: true, categoria: r.categoria, destino: destinoDe(u) }); }
          avisos.avisarCadastro({ login: r.login, nome: String(d.nome || '').trim() }).catch(e => console.error('aviso de cadastro:', e.message));
          return json(res, 200, { ok: true });
        } catch (e) { if (d.link) failed(ip); return json(res, 400, { erro: e.message }); }
      }
      if (p === '/api/senha/esqueci' && req.method === 'POST') {
        // sempre a mesma resposta, para ninguém descobrir quais e-mails têm cadastro
        const ip = ipOf(req); if (tooMany(ip)) return json(res, 429, { erro: 'Muitas tentativas. Espere 15 minutos.' });
        let d = {}; try { d = JSON.parse(await body(req, 5e3)); } catch (e) { return json(res, 400, { erro: 'Pedido inválido' }); }
        if (cfg.robo && !robo.confere(d.robo)) return json(res, 400, { erro: 'Marque “Não sou robô” antes de continuar.', robo: true });
        const login = String(d.email || '').trim().toLowerCase();
        if (!EMAIL_RE.test(login)) return json(res, 400, { erro: 'Digite o seu e-mail.' });
        failed(ip); // conta como tentativa: no máximo 10 pedidos por IP a cada 15 minutos
        if (!email.ligado()) return json(res, 503, { erro: 'O envio de e-mail ainda não está ligado. Peça um link novo ao administrador.' });
        if (auth.podeRedefinir(login)) {
          const u = auth.getUser(login); const c = auth.invite(login, 2);
          const r = await mandarLinkSenha(login, u.nome, baseUrl(req) + '/convite?t=' + c.token, '2 horas', true);
          console.log('esqueci a senha', login, r);
        }
        return json(res, 200, { ok: true });
      }
      if (p === '/api/cadastro/link' && req.method === 'GET') {
        const i = auth.linkInfo(url.searchParams.get('t') || ''); return i ? json(res, 200, { categoria: i.nome }) : json(res, 404, { erro: 'Este link de cadastro não vale mais. Peça um novo ao administrador.' });
      }
      if (p === '/api/login' && req.method === 'POST') {
        const ip = ipOf(req);
        if (tooMany(ip)) return json(res, 429, { erro: 'Muitas tentativas. Espere 15 minutos.' });
        let d = {}; try { d = JSON.parse(await body(req, 10e3)); } catch (e) { return json(res, 400, { erro: 'Pedido inválido' }); }
        if (cfg.robo && !robo.confere(d.robo)) return json(res, 400, { erro: 'Marque “Não sou robô” antes de entrar.', robo: true });
        let u = auth.check(d.login, d.senha);
        if (!u && cfg.crmToken && String(d.login || '').includes('@')) {
          // usuário do CRM com a chave "Central de Produção" ligada entra com o mesmo e-mail e senha
          const r = await conferirCrm(d).catch(e => { console.error('CRM:', e.message); return { ok: false, motivo: 'fora' }; });
          if (r.ok) u = auth.ligarCrm(r.usuario);
          else if (r.motivo === 'codigo') return json(res, 401, { erro: d.codigo ? 'Código do autenticador incorreto.' : 'Digite o código do autenticador (verificação em 2 etapas do CRM).', codigo: true });
          else if (r.motivo === 'desligado') { failed(ip); return json(res, 403, { erro: 'Seu acesso à Central de Produção está desligado. Peça ao administrador para ligar no cadastro do CRM.' }); }
          else if (r.motivo === 'fora') return json(res, 503, { erro: 'Não consegui falar com o CRM agora. Tente de novo em instantes.' });
        }
        if (!u && auth.aguardando(d.login, d.senha)) return json(res, 403, { erro: 'Seu cadastro está aguardando a aprovação do administrador. Assim que ele aprovar, é só entrar com o mesmo e-mail e senha.' });
        if (u) auth.touch(u.login);
        if (!u) { failed(ip); return json(res, 401, { erro: 'Login ou senha incorretos' }); }
        tries.delete(ip);
        res.setHeader('Set-Cookie', setCookie(req, auth.issue(u), Math.floor(auth.ttlMs / 1000)));
        return json(res, 200, { ok: true, nome: u.nome, destino: destinoDe(u) });
      }
      if (p === '/sair') { res.setHeader('Set-Cookie', setCookie(req, '', 0)); return send(res, 302, '', { Location: '/login' }); }

      const user = auth.verify(cookies(req)[COOKIE]);
      if (!user) {
        if (p.startsWith('/api/')) return json(res, 401, { erro: 'Sessão expirada', code: 'sessao' });
        return send(res, 302, '', { Location: '/login' });
      }

      // Entrada do Grupo RMB: duas opções (Central de Produção e Trello Grupo), cada uma só com a chave ligada
      const sis = user.sistemas || { central: true, quadro: false };
      if (p === '/entrar' && req.method === 'GET') return sis.central ? serveFile(res, path.join(PUB, 'entrar.html')) : send(res, 302, '', { Location: sis.quadro ? '/ir/quadro' : '/sair' });
      if (p === '/ir/quadro') {
        if (!sis.quadro) return send(res, 302, '', { Location: '/entrar' });
        return send(res, 302, '', { Location: passeQuadro(user) });
      }
      if (!sis.central && p !== '/api/eu') {
        if (p.startsWith('/api/')) return json(res, 403, { erro: 'Seu acesso à Central de Produção está desligado.' });
        return send(res, 302, '', { Location: '/entrar' });
      }
      if (p === '/api/eu' && req.method === 'GET') return json(res, 200, Object.assign({}, user, { todosQuadros: todosQuadros(user) }));
      if (p === '/configuracoes' && req.method === 'GET') return serveFile(res, path.join(PUB, 'configuracoes.html'));
      if (p.startsWith('/api/') && req.method !== 'GET' && !String(req.headers['content-type'] || '').startsWith('application/json')) return json(res, 415, { erro: 'Use JSON' });

      if (p === '/api/mcp' && req.method === 'POST') {
        let d; try { d = JSON.parse(await body(req, 50e3)); } catch (e) { return json(res, 400, { erro: 'Pedido inválido' }); }
        if (d.server !== 'Trello') return json(res, 400, { error: { code: 'server_not_connected', message: 'Conector não disponível na plataforma: ' + d.server } });
        try { return json(res, 200, { payload: await trello.callTool(d.tool, d.input, ctxOf(user)) }); }
        catch (e) {
          const code = e.code || 'tool_error';
          if (!e.code) console.error('trello', e);
          return json(res, code === 'rate_limited' ? 429 : 502, { error: { code, message: e.message, retryable: !!e.retryable, retryAfterMs: e.retryAfterMs || 0 } });
        }
      }
      if (p.startsWith('/api/db/')) {
        const dp = p.slice('/api/db/'.length);
        // a cópia compartilhada tem os dois quadros: só quem vê os dois lê ou grava
        if (/^(snap|resumo)\//.test(dp) && !todosQuadros(user)) return req.method === 'GET' ? json(res, 200, { exists: false, data: null }) : json(res, 200, { ok: true, ignorado: true });
        // configurações da equipe e metas: só administradores alteram
        // usuário comum só grava o que o próprio painel salva ao ler o Trello (cópia, resumo e controle do backup); o resto é do administrador
        // perfis com permissão de edição gravam a configuração correspondente (ex.: gerente ajusta a meta do dia)
        if ((req.method === 'PUT' || req.method === 'DELETE') && !isAdmin(user) && !/^(snap|resumo|backup)\//.test(dp) && !PERM_DOC.some(([re, a]) => re.test(dp) && pode(user, a))) return json(res, 403, { erro: 'Seu perfil não pode alterar esta configuração' });
        try {
          if (req.method === 'GET') return json(res, 200, store.get(dp));
          if (req.method === 'PUT') { const d = JSON.parse(await body(req, 2e6)); store.set(dp, d); return json(res, 200, { ok: true }); }
        } catch (e) { return json(res, e.status || 400, { erro: e.message }); }
        return json(res, 405, { erro: 'Método não permitido' });
      }
      if (p === '/api/eu' && req.method === 'PUT') {
        let d; try { d = JSON.parse(await body(req, 600e3)); } catch (e) { return json(res, 400, { erro: 'Pedido inválido' }); }
        try { return json(res, 200, auth.updateOwn(user.login, d)); } catch (e) { return json(res, 400, { erro: e.message }); }
      }
      if (p.startsWith('/foto/') && req.method === 'GET') {
        const f = auth.fotoDe(decodeURIComponent(p.slice(6))); if (!f) return send(res, 404, '');
        const m = f.match(/^data:([^;]+);base64,(.*)$/);
        return send(res, 200, Buffer.from(m[2], 'base64'), { 'Content-Type': m[1], 'Cache-Control': 'private, max-age=86400' });
      }
      if (p === '/api/minha-senha' && req.method === 'POST') {
        let d; try { d = JSON.parse(await body(req, 10e3)); } catch (e) { return json(res, 400, { erro: 'Pedido inválido' }); }
        try { auth.changeOwnPassword(user.login, d.atual, d.nova); } catch (e) { return json(res, 400, { erro: e.message }); }
        res.setHeader('Set-Cookie', setCookie(req, auth.issue(user), Math.floor(auth.ttlMs / 1000)));
        return json(res, 200, { ok: true });
      }
      if (p === '/api/perfis' || p.startsWith('/api/perfis/')) {
        if (!isAdmin(user)) return json(res, 403, { erro: 'Só administradores gerenciam perfis' });
        const id = decodeURIComponent(p.slice('/api/perfis/'.length));
        try {
          if (p === '/api/perfis' && req.method === 'GET') return json(res, 200, { perfis: auth.listPerfis(), acoes: auth.ACOES });
          if (p === '/api/perfis' && req.method === 'POST') { const d = JSON.parse(await body(req, 20e3)); const r = auth.savePerfil(null, d); console.log('perfil criado', r.id, 'por', user.login); return json(res, 200, r); }
          if (id && req.method === 'PUT') { const d = JSON.parse(await body(req, 20e3)); const r = auth.savePerfil(id, d); console.log('perfil alterado', id, 'por', user.login); return json(res, 200, r); }
          if (id && req.method === 'DELETE') { auth.removePerfil(id); console.log('perfil removido', id, 'por', user.login); return json(res, 200, { ok: true }); }
        } catch (e) { return json(res, e.status || 400, { erro: e.message }); }
        return json(res, 405, { erro: 'Método não permitido' });
      }
      if (p === '/api/links-cadastro' || p.startsWith('/api/links-cadastro/')) {
        if (!isAdmin(user)) return json(res, 403, { erro: 'Só administradores geram links de cadastro' });
        try {
          const comLink = x => Object.assign({}, x, { link: baseUrl(req) + '/login?cadastro=' + x.token });
          if (req.method === 'GET') return json(res, 200, { links: auth.listLinks().filter(x => x.ativo).map(comLink) });
          if (req.method === 'POST') { const d = JSON.parse(await body(req, 5e3)); const x = auth.criarLink(d.papel, user.login); console.log('link de cadastro', x.papel, 'por', user.login); return json(res, 200, comLink(x)); }
          if (req.method === 'DELETE') { auth.desligarLink(decodeURIComponent(p.slice('/api/links-cadastro/'.length))); return json(res, 200, { ok: true }); }
        } catch (e) { return json(res, 400, { erro: e.message }); }
        return json(res, 405, { erro: 'Método não permitido' });
      }
      if (p === '/api/usuarios' || p.startsWith('/api/usuarios/')) {
        if (!isAdmin(user)) return json(res, 403, { erro: 'Só administradores gerenciam usuários' });
        const alvo = decodeURIComponent(p.slice('/api/usuarios/'.length));
        try {
          if (p === '/api/usuarios' && req.method === 'GET') return json(res, 200, { usuarios: auth.listUsers(), quadros: Object.keys(BOARD_KEYS), perfis: auth.listPerfis() });
          if (p === '/api/usuarios' && req.method === 'POST') {
            const d = JSON.parse(await body(req, 10e3)); const l = auth.createUser(d); console.log('usuário criado', l, 'por', user.login);
            const c = d.senha ? null : auth.invite(l); const out = auth.getUser(l);
            if (c) out.convite = { link: baseUrl(req) + '/convite?t=' + c.token, dias: c.dias };
            if (c) out.convite.email = await mandarLinkSenha(l, out.nome, out.convite.link, c.dias + ' dias');
            out.site = baseUrl(req);
            return json(res, 200, out);
          }
          const ma = /^([^/]+)\/aprovar$/.exec(alvo);
          if (ma && req.method === 'POST') { const d = JSON.parse(await body(req, 10e3)); const u = auth.aprovar(ma[1], d.papel); console.log('cadastro aprovado', u.login, 'por', user.login); return json(res, 200, u); }
          const mc = /^([^/]+)\/convite$/.exec(alvo);
          if (mc && req.method === 'POST') {
            const l = mc[1]; const c = auth.invite(l); console.log('convite gerado', l, 'por', user.login);
            const u = auth.getUser(l); const link = baseUrl(req) + '/convite?t=' + c.token;
            return json(res, 200, Object.assign(u, { convite: { link, dias: c.dias, email: await mandarLinkSenha(u.login, u.nome, link, c.dias + ' dias') }, site: baseUrl(req) }));
          }
          if (alvo && req.method === 'PUT') { const d = JSON.parse(await body(req, 10e3)); const u = auth.updateUser(alvo, d, user.login); console.log('usuário alterado', alvo, 'por', user.login); return json(res, 200, u); }
          if (alvo && req.method === 'DELETE') { if (!auth.removeUser(alvo, user.login)) return json(res, 404, { erro: 'Usuário não encontrado' }); console.log('usuário removido', alvo, 'por', user.login); return json(res, 200, { ok: true }); }
        } catch (e) { return json(res, e.status || 400, { erro: e.message }); }
        return json(res, 405, { erro: 'Método não permitido' });
      }
      if (p === '/api/email' || p.startsWith('/api/email/')) {
        if (!isAdmin(user)) return json(res, 403, { erro: 'Só administradores mexem no e-mail' });
        try {
          if (p === '/api/email' && req.method === 'GET') return json(res, 200, { ligado: email.ligado(), remetente: email.remetente, config: avisos.cfg() });
          if (p === '/api/email' && req.method === 'PUT') {
            const d = JSON.parse(await body(req, 10e3));
            const para = [...new Set(String(Array.isArray(d.para) ? d.para.join(',') : d.para || '').split(/[\s,;]+/).map(x => x.trim().toLowerCase()).filter(Boolean))];
            const ruim = para.find(x => !EMAIL_RE.test(x)); if (ruim) throw new Error('E-mail inválido: ' + ruim);
            if (para.length > 20) throw new Error('No máximo 20 e-mails');
            const hora = Math.min(20, Math.max(5, parseInt(d.hora, 10) || 7));
            const c = { para, resumo: !!d.resumo, hora, cadastro: d.cadastro !== false };
            store.set('email/config', c); console.log('e-mail configurado por', user.login, para.length, 'destinatários');
            return json(res, 200, { ligado: email.ligado(), remetente: email.remetente, config: avisos.cfg() });
          }
          if (p === '/api/email/teste' && req.method === 'POST') {
            const d = JSON.parse(await body(req, 5e3)); const para = String(d.para || '').trim().toLowerCase();
            if (!EMAIL_RE.test(para)) throw new Error('Digite um e-mail válido');
            if (!email.ligado()) throw new Error('Falta a chave do Resend (RESEND_API_KEY) no Railway.');
            const r = await email.enviar({ para, assunto: 'Teste de e-mail da Central de Produção', html: email.modelo('Teste de e-mail', '<p>Se você está lendo isto, o envio de e-mail da Central de Produção está funcionando.</p><p style="color:#6b645b;font-size:12px">Pedido por ' + esc(user.nome) + '.</p>'), texto: 'Teste de e-mail da Central de Produção: funcionando.' });
            if (!r.ok) throw new Error('O Resend recusou: ' + r.motivo);
            return json(res, 200, { ok: true });
          }
          if (p === '/api/email/resumo' && req.method === 'POST') {
            if (!email.ligado()) throw new Error('Falta a chave do Resend (RESEND_API_KEY) no Railway.');
            const c = avisos.cfg(); if (!c.para.length) throw new Error('Salve pelo menos um e-mail na lista antes.');
            const r = await avisos.enviarResumo(c.para); if (!r.ok) throw new Error(r.motivo);
            return json(res, 200, { ok: true });
          }
        } catch (e) { return json(res, 400, { erro: e.message }); }
        return json(res, 405, { erro: 'Método não permitido' });
      }
      if (p.startsWith('/api/')) return json(res, 404, { erro: 'Não encontrado' });

      // painel: injeta o perfil do usuário antes do app carregar
      if (p === '/' || p === '/index.html') {
        return fs.readFile(path.join(PUB, 'index.html'), 'utf8', (err, html) => {
          if (err) return send(res, 500, 'Erro');
          const eu = JSON.stringify({ login: user.login, nome: user.nome, papel: user.papel, perm: user.perm, quadros: user.quadros, sistemas: user.sistemas, fotoV: user.fotoV, cargo: user.cargo }).replace(/</g, '\\u003c');
          send(res, 200, html.replace('<script src="plataforma.js"></script>', '<script>window.USUARIO=' + eu + '</script>\n<script src="plataforma.js"></script>'), { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
        });
      }
      // arquivos do painel
      const rel = p === '/' ? 'index.html' : decodeURIComponent(p).replace(/^\/+/, '');
      const file = path.normalize(path.join(PUB, rel));
      if (!file.startsWith(PUB + path.sep) || rel.includes('\0')) return send(res, 404, 'Não encontrado');
      return serveFile(res, file);
    } catch (e) {
      console.error(e); if (!res.headersSent) json(res, 500, { erro: 'Erro interno' });
    }
  });
  srv.avisos = avisos;
  return srv;
}

function configFromEnv() {
  loadEnvFile(path.join(__dirname, '..', '.env'));
  const env = process.env;
  let secret = env.SESSION_SECRET;
  if (!secret) { secret = crypto.randomBytes(32).toString('hex'); console.warn('SESSION_SECRET não definido: usando um aleatório (sessões caem a cada reinício).'); }
  return {
    port: parseInt(env.PORT, 10) || 3000,
    dataDir: path.resolve(env.DATA_DIR || path.join(__dirname, '..', 'data')),
    sessionSecret: secret, sessionDays: parseInt(env.SESSION_DAYS, 10) || 14,
    cookieSecure: env.COOKIE_SECURE === '1',
    robo: env.ROBO !== '0', // "Não sou robô" no login, cadastro e convite (ROBO=0 desliga)
    publicUrl: env.PUBLIC_URL || '', // ex.: https://central.grupormbcrm.com.br (links de convite)
    // login pelo CRM (chave Central de Produção no cadastro do CRM); sem token, só usuários daqui
    // 17/12: só o administrador abre a Central; os demais vão direto ao Trello Grupo (CENTRAL_SO_ADMIN=0 volta ao modo antigo)
    centralSoAdmin: env.CENTRAL_SO_ADMIN !== '0',
    crmUrl: env.CRM_URL || 'https://www.grupormbcrm.com.br', crmToken: env.SSO_PRODUCAO_TOKEN || '',
    quadroUrl: env.QUADRO_URL || 'https://quadro-producao-production.up.railway.app', quadroSecret: env.QUADRO_SSO_SECRET || '',
    // e-mail pelo Resend (mesma conta do CRM); sem a chave a Central só não manda e-mail
    resendKey: env.RESEND_API_KEY || '', emailFrom: env.EMAIL_REMETENTE || 'Central de Produção <producao@grupormbcrm.com.br>',
    trelloKey: env.TRELLO_KEY, trelloToken: env.TRELLO_TOKEN,
    // FORTUNE GERAL e PRODUCAO EVOLUTE
    boards: String(env.TRELLO_BOARDS || '5ce2b1f7f1bdde76a1695e79,5ce2ce6eaa53978d1a1b1366').split(',').map(s => s.trim()).filter(Boolean)
  };
}

if (require.main === module) {
  const cfg = configFromEnv();
  const auth = createAuth({ dataDir: cfg.dataDir, secret: cfg.sessionSecret });
  if (!auth.hasUsers() && process.env.ADMIN_LOGIN && process.env.ADMIN_SENHA) { auth.setUser(process.env.ADMIN_LOGIN, process.env.ADMIN_SENHA, process.env.ADMIN_NOME); console.log('Usuário inicial criado:', process.env.ADMIN_LOGIN); }
  // ajuste de categoria pelo painel do Railway, sem precisar entrar (ex.: PAPEL_AJUSTE="email@x.com:producao").
  // Só troca usuário que existe e nunca para/de administrador.
  for (const par of String(process.env.PAPEL_AJUSTE || '').split(',').map(x => x.trim()).filter(Boolean)) {
    const i = par.lastIndexOf(':'); const l = par.slice(0, i), papel = par.slice(i + 1); const u = auth.getUser(l);
    if (!u || u.papel === 'admin' || papel === 'admin' || u.papel === papel) continue;
    try { auth.updateUser(l, { papel }, 'sistema'); console.log('categoria ajustada', l, u.papel, '→', papel); } catch (e) { console.warn('ajuste de categoria', l, e.message); }
  }
  if (!auth.hasUsers()) console.warn('Nenhum usuário cadastrado. Rode: npm run usuario -- adicionar <login> "<Nome>"');
  if (!cfg.trelloKey || !cfg.trelloToken) console.warn('TRELLO_KEY/TRELLO_TOKEN não definidos: o painel vai mostrar só a última cópia salva.');
  const srv = createServer(cfg);
  srv.listen(cfg.port, () => console.log('Central de Produção em http://localhost:' + cfg.port));
  // resumo diário por e-mail: confere a cada 10 minutos se já passou da hora escolhida
  const tique = () => srv.avisos.tique().catch(e => console.error('resumo por e-mail:', e.message));
  setTimeout(tique, 60e3); setInterval(tique, 10 * 60e3);
  if (!cfg.resendKey) console.warn('RESEND_API_KEY não definido: a Central não manda e-mail.');
}

module.exports = { createServer, configFromEnv };
