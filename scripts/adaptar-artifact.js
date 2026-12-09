#!/usr/bin/env node
'use strict';
/*
 * Adapta os arquivos do artifact "Central de Produção" para rodar na plataforma.
 *
 * Fluxo para trazer uma versão nova do artifact:
 *   1. copie index.html, app.js, model.js e plano.js do artifact para public/
 *   2. rode: npm run adaptar
 *
 * O script é idempotente e falha se algum trecho esperado sumiu do artifact,
 * para ninguém publicar uma versão meio adaptada.
 */
const fs = require('fs');
const path = require('path');
const PUB = path.join(__dirname, '..', 'public');

const PATCHES = {
  'index.html': [
    // carrega a ponte com o servidor antes do app
    ['<script src="model.js"></script>', '<script src="plataforma.js"></script>\n<script src="model.js"></script>']
  ],
  'app.js': [
    ["needs_reauth: 'A conexão do Trello expirou. Reconecte o Trello em claude.ai, Configurações, Conectores.'",
      "needs_reauth: 'A chave de acesso do Trello no servidor expirou ou foi revogada. Avise o administrador para gerar um token novo.'"],
    ["server_not_connected: 'O conector Trello não está adicionado para você. Adicione em claude.ai, Configurações, Conectores.'",
      "server_not_connected: 'O servidor ainda não tem a chave do Trello configurada (TRELLO_KEY e TRELLO_TOKEN). Avise o administrador.'"],
    // backup no Drive: na plataforma passa a ser feito pelo servidor (fase 2); o navegador não tenta mais
    ["async function backupDrive() {\n",
      "async function backupDrive() {\n  if (window.PLATAFORMA) { bkStatus('Backup no Drive: na plataforma, a cópia diária será feita pelo servidor.'); return; }\n"],
    ["'Conexão ao vivo com o Trello pela conta conectada no claude.ai de quem abre a página.'",
      "'Conexão ao vivo com o Trello pelo servidor da Central de Produção.'"],
    ['<p>Cada pessoa que abre a página usa a própria conexão com o Trello no claude.ai. Quem não tiver o Trello conectado vê a última cópia salva por alguém que abriu com conexão, com a data dessa cópia no topo.',
      '<p>Cada pessoa entra com o próprio usuário e senha. O servidor lê o Trello com uma chave única e guarda a última leitura; se o Trello estiver fora do ar, o painel mostra essa cópia com a data no topo.'],
    ["'<div class=\"banner\">Sem conexão com o Trello e sem cópia salva. Conecte o Trello em claude.ai, Configurações, Conectores, e abra a página de novo.</div>'",
      "'<div class=\"banner\">Sem conexão com o servidor e sem cópia salva. Recarregue a página em alguns minutos.</div>'"]
  ]
};

let changed = 0, missing = [];
for (const [file, list] of Object.entries(PATCHES)) {
  const f = path.join(PUB, file);
  let s = fs.readFileSync(f, 'utf8');
  for (const [from, to] of list) {
    if (s.includes(to)) continue; // já aplicado
    if (!s.includes(from)) { missing.push(file + ': ' + from.slice(0, 90)); continue; }
    s = s.split(from).join(to); changed++;
  }
  fs.writeFileSync(f, s);
}
if (missing.length) {
  console.error('Trechos não encontrados (o artifact mudou; ajuste scripts/adaptar-artifact.js):\n - ' + missing.join('\n - '));
  process.exit(1);
}
console.log(changed ? changed + ' ajuste(s) aplicados.' : 'Nada a fazer: arquivos já adaptados.');
