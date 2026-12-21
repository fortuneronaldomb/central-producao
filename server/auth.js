'use strict';
/* Usuários e sessões. Senhas com scrypt; sessão num cookie assinado (HMAC), sem banco. */
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');

function createAuth(opts) {
  const file = path.join(opts.dataDir, 'usuarios.json');
  const secret = opts.secret;
  const ttlMs = (opts.sessionDays || 14) * 864e5;

  const load = () => { try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { return {}; } };
  const save = u => { fs.mkdirSync(path.dirname(file), { recursive: true }); fs.writeFileSync(file + '.tmp', JSON.stringify(u, null, 2)); fs.renameSync(file + '.tmp', file); };
  const norm = s => String(s || '').trim().toLowerCase();
  const QUADROS = opts.quadros || ['FG', 'EV'];
  // perfis de acesso (categorias): admin é fixo; os outros o administrador cria e ajusta
  const pfile = path.join(opts.dataDir, 'perfis.json');
  // relatório, PDF e exportar são só do administrador (Ronaldo, 16/12): não entram nos perfis
  const ACOES = ['meta', 'alertas', 'equipe', 'recados'];
  // Categorias do Grupo RMB (Ronaldo, 16/12): ADM, Gerência, Produção, Compras, Vendedores, Logística e Financeiro.
  // Os ids ficam fixos (o quadro Trello Grupo usa os mesmos); o admin ajusta abas e ações em Configurações.
  const PADRAO = {
    usuario: { nome: 'Usuário', abas: null, acoes: [] },
    gerente: { nome: 'Gerência', abas: null, acoes: ['meta'] },
    producao: { nome: 'Produção', abas: ['visao', 'meta', 'prontos', 'setores', 'funil', 'material', 'turnos', 'etapas', 'ranking', 'cronograma', 'gravacoes', 'pedidos', 'alertas'], acoes: [] },
    compras: { nome: 'Compras', abas: ['visao', 'material', 'funil', 'pedidos', 'alertas', 'prazos'], acoes: [] },
    vendedor: { nome: 'Vendedores', abas: ['visao', 'prontos', 'funil', 'carteira', 'pedidos', 'alertas', 'prazos'], acoes: [] },
    logistica: { nome: 'Logística', abas: ['visao', 'prontos', 'pedidos', 'alertas', 'prazos'], acoes: [] },
    financeiro: { nome: 'Financeiro', abas: ['visao', 'prontos', 'carteira', 'pedidos', 'prazos', 'produtividade'], acoes: [] },
    // 17/12 (Ronaldo): quem atualiza o link da arte e anexa a arte no cartão (no quadro: p=artes)
    artes: { nome: 'Artes', abas: ['visao', 'pedidos', 'alertas', 'prazos'], acoes: [] },
    // 17/12 (Ronaldo): estoque separado de Compras (recebe, conta e separa material; no quadro: p=estoque)
    estoque: { nome: 'Estoque', abas: ['visao', 'material', 'pedidos', 'alertas', 'prazos'], acoes: [] }
  };
  const VERSAO_CATEGORIAS = 4;
  const loadPerfis = () => {
    let p = null; try { p = JSON.parse(fs.readFileSync(pfile, 'utf8')); } catch (e) { }
    p = p && typeof p === 'object' ? p : JSON.parse(JSON.stringify(PADRAO));
    // uma vez: entram as categorias que faltarem e "Gerente" vira "Gerência" (perfis já ajustados ficam como estão)
    if ((p._v || 0) < VERSAO_CATEGORIAS) {
      for (const [id, x] of Object.entries(PADRAO)) if (!p[id]) p[id] = JSON.parse(JSON.stringify(x));
      if (p.gerente && p.gerente.nome === 'Gerente') p.gerente.nome = 'Gerência';
      p._v = VERSAO_CATEGORIAS; try { savePerfis(p); } catch (e) { }
    }
    if (!p.usuario) p.usuario = JSON.parse(JSON.stringify(PADRAO.usuario)); delete p.admin; delete p._v; return p;
  };
  const savePerfis = p => { p = Object.assign({}, p, { _v: VERSAO_CATEGORIAS }); fs.mkdirSync(path.dirname(pfile), { recursive: true }); fs.writeFileSync(pfile + '.tmp', JSON.stringify(p, null, 2)); fs.renameSync(pfile + '.tmp', pfile); };
  const papelOk = id => id === 'admin' || Object.prototype.hasOwnProperty.call(loadPerfis(), id);
  const ADMIN_PERM = { nome: 'Administrador', abas: null, acoes: ACOES.slice() };
  function permDe(papel) {
    if (papel === 'admin') return ADMIN_PERM;
    const x = loadPerfis()[papel] || loadPerfis().usuario;
    return { nome: x.nome, abas: Array.isArray(x.abas) ? x.abas.slice() : null, acoes: (x.acoes || []).filter(a => ACOES.includes(a)) };
  }
  // usuários antigos sem papel viram administradores; papel de perfil apagado cai para usuário
  const papelDe = x => x.papel == null ? 'admin' : papelOk(x.papel) ? x.papel : 'usuario';
  // quais sistemas a pessoa abre: quem é do CRM segue as chaves do CRM (atualizadas a cada login);
  // quem é da Central sempre abre a Central, e o Trello Grupo só com a chave ligada aqui (admin sempre)
  // 17/12 (Ronaldo): Trello Grupo separado da Central. Só o administrador abre os dois; as outras categorias
  // entram direto no quadro e não veem a Central.
  const soAdminNaCentral = opts.centralSoAdmin !== false;
  const sistemasDe = x => !soAdminNaCentral ? sistemasAntigo(x) : papelDe(x) === 'admin' ? { central: true, quadro: true } : { central: false, quadro: true };
  function sistemasAntigo(x) { return  x.origem === 'crm' && x.sistemas ? { central: !!x.sistemas.central, quadro: !!x.sistemas.quadro } : { central: papelDe(x) === 'admin' || x.semCentral !== true, quadro: papelDe(x) === 'admin' || x.quadroGrupo === true }; }
  // perfil público (sem senha)
  const perfil = (login, x) => ({ login, nome: x.nome, papel: papelDe(x), perm: permDe(papelDe(x)), quadros: Array.isArray(x.quadros) ? x.quadros.filter(q => QUADROS.includes(q)) : QUADROS.slice(), ativo: x.ativo !== false, criadoEm: x.criadoEm, telefone: x.telefone || '', convitePendente: !!x.conviteHash, semSenha: !x.hash, ultimoAcesso: x.ultimoAcesso || null, pendente: !!x.pendente, origem: x.origem || 'central', cargo: x.cargo || '', fotoV: x.foto ? (x.fotoEm || 1) : 0, sistemas: sistemasDe(x) });
  function limpa(d) {
    const o = {};
    if (d.nome != null) { o.nome = String(d.nome).trim().slice(0, 60); if (!o.nome) throw new Error('Informe o nome'); }
    if (d.papel != null) { if (!papelOk(d.papel)) throw new Error('Perfil de acesso inválido'); o.papel = d.papel; }
    if (d.quadros != null) { if (!Array.isArray(d.quadros)) throw new Error('Quadros inválidos'); o.quadros = QUADROS.filter(q => d.quadros.includes(q)); if (!o.quadros.length) throw new Error('Marque pelo menos um quadro'); }
    if (d.ativo != null) o.ativo = !!d.ativo;
    if (d.quadroGrupo != null) o.quadroGrupo = !!d.quadroGrupo; // chave Trello Grupo RMB (usuários daqui)
    if (d.centralGrupo != null) o.semCentral = !d.centralGrupo; // chave Central de Produção (padrão ligada)
    else if (d.semCentral != null) o.semCentral = !!d.semCentral;
    if (d.centralGrupo === false && d.quadroGrupo === false) throw new Error('Marque pelo menos um sistema: Central de Produção ou Trello Grupo RMB');
    if (d.telefone != null) { o.telefone = String(d.telefone).replace(/\D/g, '').slice(0, 15); if (o.telefone && o.telefone.length < 10) throw new Error('Telefone incompleto: use DDD + número'); }
    return o;
  }
  const admins = u => Object.entries(u).filter(([l, x]) => { const p = perfil(l, x); return p.papel === 'admin' && p.ativo; }).map(([l]) => l);

  function hash(senha, salt) { return crypto.scryptSync(String(senha), salt, 64).toString('hex'); }
  const senhaOk = senha => { if (String(senha || '').length < 8) throw new Error('A senha precisa de pelo menos 8 caracteres'); };
  // cria ou troca a senha (uso pela linha de comando e pelo usuário inicial)
  function setUser(login, senha, nome, extra) {
    login = norm(login); if (!/^[a-z0-9._-]{2,40}$/.test(login)) throw new Error('Login inválido (use letras, números, ponto, hífen)');
    senhaOk(senha);
    const u = load(); const salt = crypto.randomBytes(16).toString('hex'); const old = u[login] || {};
    u[login] = Object.assign({}, old, { nome: nome || old.nome || login, salt, hash: hash(senha, salt), criadoEm: old.criadoEm || new Date().toISOString() }, limpa(extra || {}));
    save(u); return login;
  }
  function createUser(d) {
    const login = norm(d.login); const u = load();
    if (u[login]) throw new Error('Já existe um usuário com esse login');
    const x = limpa({ nome: d.nome || login, papel: d.papel || 'usuario', quadros: d.quadros || QUADROS, ativo: d.ativo !== false, telefone: d.telefone || '', quadroGrupo: !!d.quadroGrupo, centralGrupo: d.centralGrupo !== false });
    if (d.senha) return setUser(login, d.senha, x.nome, x);
    // sem senha: a pessoa cria a própria pelo convite
    if (!/^[a-z0-9._-]{2,40}$/.test(login)) throw new Error('Login inválido (use letras, números, ponto, hífen)');
    u[login] = Object.assign({ criadoEm: new Date().toISOString() }, x); save(u); return login;
  }
  function updateUser(login, d, quem) {
    login = norm(login); const u = load(); if (!u[login]) throw new Error('Usuário não encontrado');
    const x = limpa(d); const depois = Object.assign({}, u[login], x);
    if (login === quem && (perfil(login, depois).papel !== 'admin' || !perfil(login, depois).ativo)) throw new Error('Você não pode tirar o seu próprio acesso de administrador');
    const sobra = admins(Object.assign({}, u, { [login]: depois }));
    if (!sobra.length) throw new Error('Precisa ficar pelo menos um administrador ativo');
    u[login] = depois;
    if (d.senha) { senhaOk(d.senha); u[login].salt = crypto.randomBytes(16).toString('hex'); u[login].hash = hash(d.senha, u[login].salt); u[login].senhaEm = Date.now(); delete u[login].conviteHash; delete u[login].conviteAte; }
    save(u); return perfil(login, u[login]);
  }
  function changeOwnPassword(login, atual, nova) {
    if (!check(login, atual)) throw new Error('Senha atual incorreta');
    senhaOk(nova); const u = load(); const x = u[norm(login)];
    x.salt = crypto.randomBytes(16).toString('hex'); x.hash = hash(nova, x.salt); x.senhaEm = Date.now(); save(u);
  }
  function removeUser(login, quem) {
    const u = load(); login = norm(login); if (!u[login]) return false;
    if (quem && login === quem) throw new Error('Você não pode excluir o seu próprio usuário');
    const rest = Object.assign({}, u); delete rest[login];
    if (quem && !admins(rest).length) throw new Error('Precisa ficar pelo menos um administrador ativo');
    delete u[login]; save(u); return true;
  }
  // convite: link de uso único para a pessoa criar a própria senha
  const sha = t => crypto.createHash('sha256').update(String(t)).digest('hex');
  const CONVITE_DIAS = opts.conviteDias || 7;
  // horas: link mais curto para "Esqueci minha senha" (o convite normal vale CONVITE_DIAS dias)
  function invite(login, horas) {
    login = norm(login); const u = load(); if (!u[login]) throw new Error('Usuário não encontrado');
    const token = crypto.randomBytes(24).toString('base64url');
    u[login].conviteHash = sha(token); u[login].conviteAte = Date.now() + (horas ? horas * 3600e3 : CONVITE_DIAS * 864e5); save(u);
    return { token, dias: CONVITE_DIAS, horas: horas || null };
  }
  // quem pode receber o link de "Esqueci minha senha": login é e-mail, ativo, aprovado e com senha daqui
  // (quem entra com a senha do CRM troca a senha no CRM)
  function podeRedefinir(login) {
    const x = load()[norm(login)];
    return !!(x && norm(login).includes('@') && x.ativo !== false && !x.pendente && x.origem !== 'crm');
  }
  function findInvite(token) {
    if (!token || typeof token !== 'string' || token.length > 100) return null;
    const h = sha(token); const u = load();
    const e = Object.entries(u).find(([, x]) => x.conviteHash && x.conviteHash.length === h.length && crypto.timingSafeEqual(Buffer.from(x.conviteHash), Buffer.from(h)));
    if (!e || !(e[1].conviteAte > Date.now()) || e[1].ativo === false) return null;
    return { login: e[0], u };
  }
  function inviteInfo(token) { const f = findInvite(token); return f ? { login: f.login, nome: f.u[f.login].nome } : null; }
  function acceptInvite(token, senha) {
    const f = findInvite(token); if (!f) throw new Error('Convite inválido ou vencido. Peça um novo ao administrador.');
    senhaOk(senha); const x = f.u[f.login];
    x.salt = crypto.randomBytes(16).toString('hex'); x.hash = hash(senha, x.salt); x.senhaEm = Date.now();
    delete x.conviteHash; delete x.conviteAte; save(f.u); return perfil(f.login, x);
  }
  function touch(login) { const u = load(); const x = u[norm(login)]; if (x) { x.ultimoAcesso = new Date().toISOString(); save(u); } }

  function listPerfis() { const p = loadPerfis(); return [{ id: 'admin', nome: 'Administrador', fixo: true, abas: null, acoes: ACOES.slice() }].concat(Object.entries(p).map(([id, x]) => ({ id, nome: x.nome, base: id === 'usuario', abas: Array.isArray(x.abas) ? x.abas : null, acoes: (x.acoes || []).filter(a => ACOES.includes(a)) }))); }
  function savePerfil(id, d) {
    const p = loadPerfis();
    if (!id) { id = norm(d.nome).normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 30) || 'perfil'; let i = 2; const b = id; while (p[id] || id === 'admin') id = b + '-' + i++; }
    if (id === 'admin') throw new Error('O perfil Administrador não muda: ele vê e edita tudo');
    const nome = String(d.nome || '').trim().slice(0, 40); if (!nome) throw new Error('Dê um nome ao perfil');
    if (Object.entries(p).some(([k, x]) => k !== id && norm(x.nome) === norm(nome)) || norm(nome) === 'administrador') throw new Error('Já existe um perfil com esse nome');
    const abas = d.abas == null ? null : Array.isArray(d.abas) ? d.abas.map(String).filter(a => /^[a-z]{2,20}$/.test(a)).slice(0, 60) : null;
    if (abas && !abas.length) throw new Error('Marque pelo menos uma aba');
    p[id] = { nome, abas, acoes: Array.isArray(d.acoes) ? ACOES.filter(a => d.acoes.includes(a)) : [] };
    savePerfis(p); return listPerfis().find(x => x.id === id);
  }
  function removePerfil(id) {
    const p = loadPerfis(); if (!p[id]) throw new Error('Perfil não encontrado');
    if (id === 'usuario') throw new Error('O perfil Usuário é o padrão e não pode ser excluído (pode ser ajustado)');
    const usam = Object.values(load()).filter(x => x.papel === id).map(x => x.nome);
    if (usam.length) throw new Error('Mude antes o perfil de: ' + usam.join(', '));
    delete p[id]; savePerfis(p); return true;
  }

  function listUsers() { const u = load(); return Object.entries(u).map(([login, x]) => perfil(login, x)).sort((a, b) => a.nome.localeCompare(b.nome)); }
  // Login pelo CRM (ecossistema Grupo RMB): o CRM conferiu e-mail e senha e a chave da Central está ligada.
  // Cria ou atualiza o usuário daqui sem senha local; o que ele vê e faz é o perfil da Central.
  // Bloqueado aqui (ativo false) continua bloqueado, mesmo com a chave ligada no CRM.
  // 1º login de quem vem do CRM: ADM vira administrador, Vendedor vira Vendedores e o setor do CRM escolhe a categoria
  function categoriaCrm(c) {
    if (c.perfil === 'ADM') return 'admin';
    const st = norm(c.setor).normalize('NFD').replace(/[\u0300-\u036f]/g, '');
    const porSetor = [[/produ/, 'producao'], [/compra/, 'compras'], [/logist|entrega|expedi/, 'logistica'], [/financ/, 'financeiro'], [/arte|design|cria/, 'artes'], [/estoque|almox/, 'estoque'], [/geren/, 'gerente'], [/vend|comercial/, 'vendedor']].find(([r]) => r.test(st));
    const id = porSetor ? porSetor[1] : c.perfil === 'Vendedor' ? 'vendedor' : 'usuario';
    return papelOk(id) ? id : 'usuario';
  }
  function ligarCrm(c) {
    const login = norm(c && c.email); if (!login || !login.includes('@')) return null;
    const all = load(); const x = all[login];
    if (x && !x.origem && x.hash) return null; // já existe usuário da Central com esse login: entra pela senha daqui
    const novo = !x;
    all[login] = Object.assign(x || { papel: categoriaCrm(c), criadoEm: new Date().toISOString() }, { nome: x && x.nomeProprio ? x.nome : String(c.nome || login).slice(0, 80), origem: 'crm', crmId: c.id || null, crmPerfil: c.perfil || '', sistemas: { central: !c.sistemas || !!c.sistemas.producao, quadro: !!(c.sistemas && c.sistemas.quadro) }, empresa: c.empresa || '', telefone: (x && x.telefone) || String(c.telefone || '') });
    save(all);
    const p = perfil(login, all[login]); p.novoDoCrm = novo; return p.ativo ? p : null;
  }
  // Minha conta: a própria pessoa muda nome, WhatsApp, cargo e foto (nunca o perfil de acesso, os quadros ou o bloqueio)
  const FOTO_RE = /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+\/=]+$/;
  function updateOwn(login, d) {
    login = norm(login); const u = load(); const x = u[login]; if (!x) throw new Error('Usuário não encontrado');
    const o = limpa({ nome: d.nome, telefone: d.telefone });
    if (d.cargo != null) o.cargo = String(d.cargo).trim().slice(0, 60);
    if (d.foto === null || d.foto === '') { delete x.foto; x.fotoEm = Date.now(); }
    else if (d.foto != null) { if (!FOTO_RE.test(d.foto) || d.foto.length > 400e3) throw new Error('Foto inválida ou grande demais'); x.foto = d.foto; x.fotoEm = Date.now(); }
    if (o.nome) x.nomeProprio = true; // quem vem do CRM: o login não sobrescreve o nome escolhido aqui
    Object.assign(x, o); save(u); return perfil(login, x);
  }
  function fotoDe(login) { const x = load()[norm(login)]; return x && x.foto ? x.foto : null; }
  // Cadastro pela tela de login (Ronaldo, 17/12): a pessoa põe nome, e-mail e senha; fica aguardando até um
  // administrador aprovar e escolher a categoria. Enquanto isso não entra em nada.
  const EMAIL_RE = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;
  // Links de cadastro por categoria (Ronaldo, 17/12): o ADM gera um link para cada categoria (ex.: Produção) e
  // manda para a equipe; quem abre cria o próprio e-mail e senha e já entra nessa categoria, sem esperar aprovação.
  // O ADM pode desligar o link a qualquer momento. Nunca existe link para a categoria Administrador.
  const lfile = path.join(opts.dataDir, 'links-cadastro.json');
  const loadL = () => { try { return JSON.parse(fs.readFileSync(lfile, 'utf8')); } catch (e) { return []; } };
  const saveL = l => { fs.mkdirSync(path.dirname(lfile), { recursive: true }); fs.writeFileSync(lfile + '.tmp', JSON.stringify(l, null, 2)); fs.renameSync(lfile + '.tmp', lfile); };
  function criarLink(papel, por) {
    if (!papel || papel === 'admin' || !papelOk(papel)) throw new Error('Escolha uma categoria (Administrador não tem link)');
    const l = loadL(); if (l.filter(x => x.ativo).length >= 30) throw new Error('Muitos links ligados. Desligue alguns antes.');
    const x = { token: crypto.randomBytes(18).toString('base64url'), papel, por: por || '', criadoEm: new Date().toISOString(), ativo: true, usos: 0 };
    l.push(x); saveL(l); return x;
  }
  const listLinks = () => loadL();
  function desligarLink(token) { const l = loadL(); const x = l.find(y => y.token === token); if (!x) throw new Error('Link não encontrado'); x.ativo = false; saveL(l); return x; }
  function linkInfo(token) {
    if (!opts.linksCategoria || !token || typeof token !== 'string') return null; // desligado em 17/12: o link agora é do usuário que já existe
    const x = loadL().find(y => y.ativo && y.token.length === token.length && crypto.timingSafeEqual(Buffer.from(y.token), Buffer.from(token)));
    if (!x || !papelOk(x.papel) || x.papel === 'admin') return null;
    const pf = listPerfis().find(p => p.id === x.papel); return { papel: x.papel, nome: pf ? pf.nome : x.papel };
  }
  function pedirAcesso(d) {
    const viaLink = d.link ? linkInfo(d.link) : null; if (d.link && !viaLink) throw new Error('Este link de cadastro não vale mais. Peça um novo ao administrador.');
    const login = norm(d.email); if (!EMAIL_RE.test(login) || login.length > 80) throw new Error('Digite um e-mail válido');
    const nome = String(d.nome || '').trim().replace(/\s+/g, ' ').slice(0, 60); if (nome.length < 2) throw new Error('Digite o seu nome');
    senhaOk(d.senha);
    const u = load(); if (u[login]) throw new Error('Já existe um cadastro com esse e-mail. Use Entrar ou fale com o administrador.');
    if (!viaLink && Object.values(u).filter(x => x.pendente).length >= 30) throw new Error('Muitos cadastros aguardando aprovação. Fale com o administrador.');
    const salt = crypto.randomBytes(16).toString('hex');
    u[login] = Object.assign({ nome, salt, hash: hash(d.senha, salt), papel: viaLink ? viaLink.papel : 'usuario', quadros: QUADROS.slice(), ativo: !!viaLink, criadoEm: new Date().toISOString(), senhaEm: Date.now() }, viaLink ? { viaLink: viaLink.papel } : { pendente: true }, limpa({ telefone: d.telefone || '' }));
    save(u);
    if (viaLink) { const l = loadL(); const x = l.find(y => y.token === d.link); if (x) { x.usos = (x.usos || 0) + 1; x.ultimoUso = new Date().toISOString(); saveL(l); } }
    return viaLink ? { login, ativo: true, categoria: viaLink.nome } : { login, ativo: false };
  }
  // senha certa de um cadastro que ainda espera aprovação (para avisar em vez de "senha incorreta")
  function aguardando(login, senha) {
    const x = load()[norm(login)]; if (!x || !x.pendente || !x.hash) return false;
    const a = Buffer.from(hash(senha, x.salt), 'hex'), b = Buffer.from(x.hash, 'hex');
    return a.length === b.length && crypto.timingSafeEqual(a, b);
  }
  function aprovar(login, papel) {
    login = norm(login); const u = load(); const x = u[login]; if (!x || !x.pendente) throw new Error('Cadastro não encontrado');
    Object.assign(x, limpa({ papel: papel || 'usuario' }), { ativo: true }); delete x.pendente; save(u); return perfil(login, x);
  }
  function getUser(login) { const x = load()[norm(login)]; return x ? perfil(norm(login), x) : null; }
  function check(login, senha) {
    const u = load()[norm(login)]; if (!u || !u.hash) { hash(senha, 'x'); return null; }
    const a = Buffer.from(hash(senha, u.salt), 'hex'), b = Buffer.from(u.hash, 'hex');
    if (!(a.length === b.length && crypto.timingSafeEqual(a, b))) return null;
    const p = perfil(norm(login), u); return p.ativo ? p : null;
  }

  const sign = s => crypto.createHmac('sha256', secret).update(s).digest('base64url');
  function issue(user) {
    const body = Buffer.from(JSON.stringify({ l: user.login, i: Date.now(), e: Date.now() + ttlMs })).toString('base64url');
    return body + '.' + sign(body);
  }
  function verify(tok) {
    if (!tok || typeof tok !== 'string') return null;
    const [body, sig] = tok.split('.'); if (!body || !sig) return null;
    const exp = Buffer.from(sign(body)), got = Buffer.from(sig);
    if (exp.length !== got.length || !crypto.timingSafeEqual(exp, got)) return null;
    try {
      const p = JSON.parse(Buffer.from(body, 'base64url').toString()); if (p.e < Date.now()) return null;
      const x = load()[p.l]; if (!x) return null;
      if (x.senhaEm && (p.i || 0) < x.senhaEm) return null; // senha trocada: sessões antigas caem
      const pf = perfil(p.l, x); return pf.ativo ? pf : null;
    } catch (e) { return null; }
  }

  return { podeRedefinir, criarLink, listLinks, desligarLink, linkInfo, pedirAcesso, aguardando, aprovar, updateOwn, fotoDe, ligarCrm, ACOES, listPerfis, savePerfil, removePerfil, permDe, invite, inviteInfo, acceptInvite, touch, setUser, createUser, updateUser, changeOwnPassword, removeUser, listUsers, getUser, check, issue, verify, ttlMs, QUADROS, hasUsers: () => Object.keys(load()).length > 0 };
}

module.exports = { createAuth };
