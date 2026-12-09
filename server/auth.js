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

  function hash(senha, salt) { return crypto.scryptSync(String(senha), salt, 64).toString('hex'); }
  function setUser(login, senha, nome) {
    login = norm(login); if (!/^[a-z0-9._-]{2,40}$/.test(login)) throw new Error('Login inválido (use letras, números, ponto, hífen)');
    if (String(senha || '').length < 8) throw new Error('A senha precisa de pelo menos 8 caracteres');
    const u = load(); const salt = crypto.randomBytes(16).toString('hex');
    u[login] = { nome: nome || (u[login] && u[login].nome) || login, salt, hash: hash(senha, salt), criadoEm: (u[login] && u[login].criadoEm) || new Date().toISOString() };
    save(u); return login;
  }
  function removeUser(login) { const u = load(); login = norm(login); if (!u[login]) return false; delete u[login]; save(u); return true; }
  function listUsers() { const u = load(); return Object.entries(u).map(([login, x]) => ({ login, nome: x.nome, criadoEm: x.criadoEm })); }
  function check(login, senha) {
    const u = load()[norm(login)]; if (!u) { hash(senha, 'x'); return null; }
    const a = Buffer.from(hash(senha, u.salt), 'hex'), b = Buffer.from(u.hash, 'hex');
    return a.length === b.length && crypto.timingSafeEqual(a, b) ? { login: norm(login), nome: u.nome } : null;
  }

  const sign = s => crypto.createHmac('sha256', secret).update(s).digest('base64url');
  function issue(user) {
    const body = Buffer.from(JSON.stringify({ l: user.login, n: user.nome, e: Date.now() + ttlMs })).toString('base64url');
    return body + '.' + sign(body);
  }
  function verify(tok) {
    if (!tok || typeof tok !== 'string') return null;
    const [body, sig] = tok.split('.'); if (!body || !sig) return null;
    const exp = Buffer.from(sign(body)), got = Buffer.from(sig);
    if (exp.length !== got.length || !crypto.timingSafeEqual(exp, got)) return null;
    try { const p = JSON.parse(Buffer.from(body, 'base64url').toString()); if (p.e < Date.now()) return null; if (!load()[p.l]) return null; return { login: p.l, nome: p.n }; } catch (e) { return null; }
  }

  return { setUser, removeUser, listUsers, check, issue, verify, ttlMs, hasUsers: () => Object.keys(load()).length > 0 };
}

module.exports = { createAuth };
