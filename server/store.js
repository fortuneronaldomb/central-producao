'use strict';
/* Armazenamento simples de documentos JSON em disco (substitui o "db" do artifact).
   Usado para a cópia compartilhada da última leitura (snap/*), o resumo e o registro do backup. */
const fs = require('fs');
const path = require('path');

const VALID = /^[A-Za-z0-9_-]+(\/[A-Za-z0-9_-]+){0,3}$/;

function createStore(dataDir) {
  const dir = path.join(dataDir, 'docs');
  fs.mkdirSync(dir, { recursive: true });
  const fileOf = p => { if (!VALID.test(p)) throw new Error('caminho inválido'); return path.join(dir, p.replace(/\//g, '__') + '.json'); };
  return {
    get(p) { try { return { exists: true, data: JSON.parse(fs.readFileSync(fileOf(p), 'utf8')) }; } catch (e) { if (e.message === 'caminho inválido') throw e; return { exists: false, data: null }; } },
    set(p, data) { const f = fileOf(p); fs.writeFileSync(f + '.tmp', JSON.stringify(data)); fs.renameSync(f + '.tmp', f); }
  };
}

module.exports = { createStore, VALID };
