#!/usr/bin/env node
'use strict';
/*
 * Gerencia os usuários que podem entrar na Central de Produção.
 *   npm run usuario -- adicionar <login> "<Nome>"      (pede a senha)
 *   npm run usuario -- senha <login>                   (troca a senha)
 *   npm run usuario -- remover <login>
 *   npm run usuario -- listar
 */
const readline = require('readline');
const { createAuth } = require('../server/auth');
const { configFromEnv } = require('../server/index');

const cfg = configFromEnv();
const auth = createAuth({ dataDir: cfg.dataDir, secret: cfg.sessionSecret });
const [cmd, login, nome] = process.argv.slice(2);

function ask(q) {
  return new Promise(resolve => {
    if (process.env.SENHA) return resolve(process.env.SENHA);
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    rl._writeToOutput = s => { if (s.includes(q)) process.stdout.write(s); };
    rl.question(q, a => { rl.close(); process.stdout.write('\n'); resolve(a); });
  });
}

(async () => {
  try {
    if (cmd === 'listar') { for (const u of auth.listUsers()) console.log(u.login.padEnd(20), u.nome, ' (desde ' + u.criadoEm.slice(0, 10) + ')'); return; }
    if (cmd === 'remover' && login) { console.log(auth.removeUser(login) ? 'Removido.' : 'Usuário não existe.'); return; }
    if ((cmd === 'adicionar' || cmd === 'senha') && login) {
      const s1 = await ask('Senha (mín. 8 caracteres): ');
      if (!process.env.SENHA) { const s2 = await ask('Repita a senha: '); if (s1 !== s2) throw new Error('As senhas não conferem'); }
      console.log('Salvo:', auth.setUser(login, s1, nome));
      return;
    }
    console.log('Uso:\n  npm run usuario -- adicionar <login> "<Nome>"\n  npm run usuario -- senha <login>\n  npm run usuario -- remover <login>\n  npm run usuario -- listar');
    process.exitCode = 1;
  } catch (e) { console.error(e.message); process.exitCode = 1; }
})();
