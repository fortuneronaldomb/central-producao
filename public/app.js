{
'use strict';
const M = window.PainelModel;
const { STAGES, GROUPS, SECTOR_N, MAT_N, BOARDS, fmtD, fmtDY, fmtDT, median, pct, dayN, bdBetween, DAY } = M;
const SRV = 'Trello';
const $ = s => document.querySelector(s);
const esc = v => String(v == null ? '' : v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const safeUrl = u => (typeof u === 'string' && u.startsWith('https://')) ? u : '';
const LS = { get(k) { try { return JSON.parse(localStorage.getItem(k)); } catch (e) { return null; } }, set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { } } };

let mcp = null, db = null, dl = null;
let RAW = null, MODEL = null, loading = false, lastFullAt = 0;
let P = Object.assign({ horizonDU: 3, paradoDU: 3, semAtualiz: 7, remarcMin: 2, proxDU: 3 }, LS.get('painel.params') || {});
const F0 = { emp: '', quadro: '', q: '', prod: '', setor: '', resp: '', etapa: '', etiqueta: '', prazo: '', bloq: '', mat: '', de: '', ate: '', base: 'entrada' };
let F = Object.assign({}, F0);
F.quadro = LS.get('painel.visao') || '';
let TAB = (location.hash || '').replace('#', '') || 'visao';
const sorts = {};
let alertSev = '';
let prazoChip = '';

// abas que o perfil de acesso do usuário pode ver (Configurações → Perfis de acesso)
const PERM = window.Perm;
const TABS = PERM.TABS.filter(t => PERM.abaOk(t[0]));
if (!TABS.some(t => t[0] === TAB)) TAB = TABS[0][0];
const ICO = { etapas: '<path d="M4 6h6v4H4zM14 14h6v4h-6z"/><path d="M10 8h3a2 2 0 0 1 2 2v4"/><path d="M13 12l2 2 2-2"/>', ranking: '<path d="M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0z"/><path d="M17 5h3v2a3 3 0 0 1-3 3M7 5H4v2a3 3 0 0 0 3 3"/>', turnos: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>', setores: '<circle cx="7" cy="8" r="3"/><circle cx="17" cy="8" r="3"/><path d="M2 20c.6-3 2.5-5 5-5s4.4 2 5 5M12 20c.6-3 2.5-5 5-5s4.4 2 5 5"/>', meta: '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><circle cx="12" cy="12" r="1.5"/>', prontos: '<path d="M20 7l-9 9-5-5"/><path d="M3 20h18"/>', previsao: '<path d="M3 17l5-5 4 4 8-8"/><path d="M15 8h5v5"/>', cronograma: '<rect x="3" y="4" width="18" height="17" rx="2"/><path d="M3 9h18M8 2v4M16 2v4M7 13h4M7 17h7"/>', gravacoes: '<path d="M12 3v4M12 17v4M3 12h4M17 12h4"/><circle cx="12" cy="12" r="4"/>', visao: '<rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/>', funil: '<path d="M3 4h18l-7 8v6l-4 2v-8z"/>', carteira: '<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20c.8-3.6 3.4-5.5 6.5-5.5s5.7 1.9 6.5 5.5"/><path d="M16 4.5a3.5 3.5 0 0 1 0 7M18.5 14.8c1.6.8 2.6 2.6 3 5.2"/>', pedidos: '<rect x="4" y="3" width="16" height="18" rx="2"/><path d="M8 8h8M8 12h8M8 16h5"/>', alertas: '<path d="M6 16V11a6 6 0 1 1 12 0v5l2 2H4z"/><path d="M10 20a2 2 0 0 0 4 0"/>', plano: '<path d="M9 11l3 3 8-8"/><path d="M20 12v7a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h9"/>', material: '<path d="M3 7l9-4 9 4-9 4z"/><path d="M3 7v10l9 4 9-4V7M12 11v10"/>', prazos: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>', produtividade: '<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>', conferencia: '<path d="M9 5H7a2 2 0 0 0-2 2v12a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V7a2 2 0 0 0-2-2h-2"/><rect x="9" y="3" width="6" height="4" rx="1"/><path d="m9 14 2 2 4-4"/>', qualidade: '<path d="M12 3l8 3v6c0 4.5-3.4 8.2-8 9-4.6-.8-8-4.5-8-9V6z"/><path d="M9 12l2 2 4-4"/>', como: '<circle cx="12" cy="12" r="9"/><path d="M9.5 9a2.5 2.5 0 1 1 3.5 2.3c-.6.3-1 .9-1 1.6V14M12 17.5v.01"/>' };
let PER = LS.get('painel.per') || '7';

/* ---------------- leitura do Trello ---------------- */
const listAri = (bk, id) => 'ari:cloud:trello::list/workspace/' + BOARDS[bk].ws + '/' + id;
const cardAri = (bk, id) => 'ari:cloud:trello::card/workspace/' + BOARDS[bk].ws + '/' + id;
const ERRMSG = {
  needs_reauth: 'A chave de acesso do Trello no servidor expirou ou foi revogada. Avise o administrador para gerar um token novo.',
  server_not_connected: 'O servidor ainda não tem a chave do Trello configurada (TRELLO_KEY e TRELLO_TOKEN). Avise o administrador.',
  selection_required: 'Há mais de um conector Trello; escolha qual usar no aviso do claude.ai.',
  not_in_manifest: 'O acesso ao Trello foi recusado para esta página.',
  approval_required: 'O Trello precisa da sua autorização para esta página. Clique em "Atualizar agora" e permita.',
  blocked_by_policy: 'Esta ferramenta do Trello não está disponível para você.',
  held_export: 'Conectores não podem rodar nesta visualização.',
  rate_limited: 'O Trello limitou o número de leituras por alguns segundos e a atualização parou no meio. Alguns números podem estar incompletos. Clique em "Atualizar agora" daqui a um minuto.',
  tool_error: 'O Trello não respondeu a uma das leituras. Alguns números podem estar incompletos. Clique em "Atualizar agora" para tentar de novo.'
};
let stepsDone = 0, stepsTotal = 1;
function prog(msg) { $('#stMsg').textContent = msg || ''; $('#progBar').style.width = Math.min(100, Math.round(100 * stepsDone / Math.max(1, stepsTotal))) + '%'; }
const is429 = e => { const t = String((e && e.message) || '') + JSON.stringify((e && e.details) || ''); return /\b429\b|rate.?limit|too many/i.test(t); };
const retryAfterOf = e => { const m = String((e && e.message) || '').match(/retryAfter\\?"?:\s*(\d+)/); return m ? +m[1] * 1000 : 0; };
let pauseUntil = 0, lastCallAt = 0;
async function call(tool, input, opt) {
  for (let a = 0; a < 6; a++) {
    const wait = Math.max(pauseUntil - Date.now(), lastCallAt + 120 - Date.now()); if (wait > 0) await new Promise(r => setTimeout(r, wait));
    lastCallAt = Date.now();
    try { const r = await mcp.callTool(SRV, tool, input, opt); return r.payload; }
    catch (e) {
      const rl = is429(e);
      if ((rl || (e && e.retryable)) && a < 5) {
        const ms = Math.max(retryAfterOf(e), (e && e.retryAfterMs) || 0, 1500 * Math.pow(2, a)) + Math.random() * 800;
        if (rl) { pauseUntil = Math.max(pauseUntil, Date.now() + ms); prog('O Trello pediu uma pausa (limite de leituras). Continuando em ' + Math.ceil(ms / 1000) + ' s…'); }
        await new Promise(r => setTimeout(r, ms)); continue;
      }
      if (rl) e.code = 'rate_limited';
      throw e;
    }
  }
}
async function pool(items, n, fn) { let i = 0; const ws = []; for (let k = 0; k < n; k++) ws.push((async () => { while (i < items.length) { const x = items[i++]; await fn(x); } })()); await Promise.all(ws); }
function slimCard(c) {
  const cf = Array.isArray(c.customFieldItems) ? Object.assign(cfToObj(c.customFieldItems), { __k: M.oid(c.id) + '|' + c.lastActivityAt }) : null;
  return { _cf: cf, id: M.oid(c.id), name: c.name, url: c.url || c.webUrl, desc: String(c.desc || '').slice(0, 900), labels: (c.labels || []).map(l => ({ name: l.name })), due: c.due, dueComplete: c.dueComplete, startedAt: c.startedAt, lastActivityAt: c.lastActivityAt, list: c.list ? { id: M.oid(c.list.id), name: c.list.name } : null, closed: c.closed, members: (c.members || []).map(m => ({ fullName: m.fullName })) };
}
function slimEv(e) {
  const o = { id: M.oid(e.id), date: e.date, creator: { fullName: e.creator && e.creator.fullName }, card: e.card ? { id: M.oid(e.card.id), name: e.card.name, url: e.card.url } : null };
  if (e.listBefore) o.listBefore = { id: M.oid(e.listBefore.id), name: e.listBefore.name };
  if (e.listAfter) o.listAfter = { id: M.oid(e.listAfter.id), name: e.listAfter.name };
  if ('dueDate' in e) o.dueDate = e.dueDate;
  if (e.commentText) o.commentText = String(e.commentText).slice(0, 2000);
  return o;
}
async function readOpen(bk) {
  const lists = Object.entries(BOARDS[bk].lists).filter(([id, st]) => M.READ_STAGES.has(st)).map(([id]) => id);
  const out = [];
  await pool(lists, 2, async id => {
    let cursor = null;
    for (let pg = 0; pg < 40; pg++) {
      const inp = { action: 'list_by_list', listId: listAri(bk, id), limit: 50 }; if (cursor) inp.cursor = cursor;
      const p = await call('trelloReadCard', inp, { cache: false });
      const cs = (p && p.cards) || {}; for (const c of cs.nodes || []) out.push(slimCard(c));
      const pi = cs.pageInfo || {}; if (!pi.hasNextPage || !pi.endCursor) break; cursor = pi.endCursor;
    }
    stepsDone++; prog('Lendo listas de ' + BOARDS[bk].nome);
  });
  return out;
}
const STREAMS = { move: ['MOVE_CARD'], due: ['UPDATE_CARD_DUE'], create: ['CREATE_CARD', 'CREATE_CARD_FROM_EMAIL', 'COPY_CARD'], close: ['UPDATE_CARD_CLOSED'], comment: ['COMMENT'] };
async function readStream(bk, kind, since, stopAt) {
  const out = []; let cursor = null;
  for (let pg = 0; pg < 120; pg++) {
    const inp = { action: 'list_activity', boardId: BOARDS[bk].id, type: STREAMS[kind], limit: 100 }; if (cursor) inp.cursor = cursor;
    const p = await call('trelloReadBoard', inp, { cache: false });
    const acts = (p && p.activities) || [];
    let older = false;
    for (const e of acts) { const t = Date.parse(e.date); if (t < since) { older = true; break; } if (stopAt && t < stopAt) { older = true; break; } out.push(slimEv(e)); }
    prog('Histórico ' + BOARDS[bk].nome + ': ' + kind + ' (' + out.length + ')');
    if (older || !p.hasMore || !p.nextCursor) break; cursor = p.nextCursor;
  }
  stepsDone++; prog();
  return out;
}
function cfToObj(items) {
  const o = {};
  for (const it of items || []) { const n = it.customField && it.customField.name; if (!n) continue; const v = it.value || {}; const t = it.customField.type; o[n] = t === 'checkbox' ? !!v.checked : t === 'number' ? v.number : t === 'date' ? v.date : v.text; }
  return o;
}
async function readCF(bk, cards, prevCF) {
  const res = {}; const todo = [];
  for (const c of cards) { const k = c.id + '|' + c.lastActivityAt; if (c._cf) { res[c.id] = c._cf; delete c._cf; continue; } if (prevCF && prevCF[c.id] && prevCF[c.id].__k === k) res[c.id] = prevCF[c.id]; else todo.push(c); }
  stepsTotal += todo.length; let done = 0;
  await pool(todo, 3, async c => {
    try { const p = await call('trelloReadCard', { action: 'list_custom_field_items', cardIdOrUrl: cardAri(bk, c.id), limit: 50 }, { cache: false }); const o = cfToObj(p && p.customFieldItems); o.__k = c.id + '|' + c.lastActivityAt; res[c.id] = o; }
    catch (e) { if (e && ERRMSG[e.code]) throw e; }
    done++; stepsDone++; if (done % 10 === 0) prog('Campos personalizados ' + BOARDS[bk].nome + ': ' + done + '/' + todo.length);
  });
  return res;
}
async function readExtra(bk, ids, prev) {
  const res = Object.assign({}, prev || {}); const todo = ids.filter(id => !res[id]).slice(0, 600);
  stepsTotal += todo.length; let done = 0;
  await pool(todo, 3, async id => {
    try { const p = await call('trelloReadCard', { action: 'get', cardIdOrUrl: cardAri(bk, id) }, { cache: { staleTime: 6 * 864e5, gcTime: 7 * 864e5 } }); const c = (p && ((p.cards && p.cards.nodes && p.cards.nodes[0]) || p.card || p)) || null; if (c && c.name) res[id] = slimCard(c); }
    catch (e) { if (e && ERRMSG[e.code]) throw e; }
    done++; stepsDone++; if (done % 10 === 0) prog('Pedidos concluídos/arquivados ' + BOARDS[bk].nome + ': ' + done + '/' + todo.length);
  });
  return res;
}
function mergeEvents(a, b) { const m = new Map(); for (const e of a || []) m.set(e.id, e); for (const e of b || []) m.set(e.id, e); return [...m.values()].sort((x, y) => Date.parse(y.date) - Date.parse(x.date)); }

async function loadAll(incremental) {
  if (loading || !mcp) return; loading = true; document.querySelectorAll('.banner.sys').forEach(x => x.remove()); $('#btnRefresh').disabled = true;
  const days = parseInt($('#selJanela').value, 10) || 60;
  const now = Date.now(); const since = now - days * DAY;
  const prev = (RAW && RAW.windowDays === days && incremental) ? RAW : null;
  const raw = { fetchedAt: now, windowDays: days, windowStart: since, boards: {}, errors: [], fonte: 'conexão Trello' };
  stepsDone = 0; stepsTotal = 2 * (Object.values(BOARDS.FG.lists).filter(s => M.READ_STAGES.has(s)).length + 5) + 2;
  try {
    // 1) cartões abertos + histórico (em paralelo por quadro)
    await Promise.all(Object.keys(BOARDS).map(async bk => {
      const P0 = prev && prev.boards[bk];
      const stopAt = P0 ? prev.fetchedAt - 3 * 3600e3 : null;
      const [open, ...evs] = await Promise.all([readOpen(bk), ...Object.keys(STREAMS).map(k => readStream(bk, k, since, stopAt))]);
      const events = {}; Object.keys(STREAMS).forEach((k, i) => { events[k] = P0 ? mergeEvents(evs[i], (P0.events[k] || []).filter(e => Date.parse(e.date) >= since)) : evs[i]; });
      raw.boards[bk] = { open, events, cf: (P0 && P0.cf) || (RAW && RAW.boards[bk] && RAW.boards[bk].cf) || {}, extra: (P0 && P0.extra) || (RAW && RAW.boards[bk] && RAW.boards[bk].extra) || {} };
    }));
    RAW = raw; rebuild('Cartões e histórico lidos; carregando campos personalizados…');
    // 2) campos personalizados dos cartões abertos
    await Promise.all(Object.keys(BOARDS).map(async bk => { raw.boards[bk].cf = await readCF(bk, raw.boards[bk].open, raw.boards[bk].cf); }));
    rebuild('Campos lidos; carregando pedidos concluídos no período…');
    // 3) cartões concluídos/arquivados no período (para setor e etiquetas)
    await Promise.all(Object.keys(BOARDS).map(async bk => {
      const openIds = new Set(raw.boards[bk].open.map(c => c.id));
      const ids = MODEL.cards.filter(c => c.bk === bk && !openIds.has(c.id) && (c.concl || c.fim || c.closedAt)).map(c => c.id);
      raw.boards[bk].extra = await readExtra(bk, ids, raw.boards[bk].extra);
    }));
    // 4) data exata de entrada na lista para quem entrou antes do histórico lido (lê o histórico do próprio cartão)
    await lerEntradas(raw, prev || RAW);
    // 4b) comentários de antes da janela, dos cartões abertos que nasceram antes dela (todos os comentários do pedido)
    await lerComentariosAntigos(raw, prev || RAW);
    // 5) conferência: leitura direta e independente dos cartões abertos de cada quadro
    raw.conferencia = await conferir(raw);
    lastFullAt = Date.now();
    rebuild('');
    LS.set('painel.raw', RAW);
    saveSnapshot().then(backupDrive);
  } catch (e) {
    const msg = (e && ERRMSG[e.code]) || ('Falha ao ler o Trello (' + ((e && e.code) || 'erro') + '). Clique em "Atualizar agora" para tentar de novo.'); console.warn('trello', e);
    raw.errors.push(msg); showBanner(msg, e && e.code);
    if (MODEL) rebuild(''); else prog('');
  } finally { loading = false; $('#btnRefresh').disabled = false; }
}
async function lerComentariosAntigos(raw, old) {
  for (const bk of Object.keys(BOARDS)) {
    const B = raw.boards[bk]; const prevC = (old && old.boards && old.boards[bk] && old.boards[bk].comAntigos) || {};
    B.comAntigos = {};
    const antigos = MODEL.cards.filter(c => c.open && c.bk === bk && parseInt(c.id.slice(0, 8), 16) * 1000 < raw.windowStart).slice(0, 300);
    stepsTotal += antigos.length;
    await pool(antigos, 3, async c => {
      // comentário de antes da janela não muda mais: reaproveita a leitura anterior
      if (prevC[c.id] && prevC[c.id].ate >= raw.windowStart) { B.comAntigos[c.id] = prevC[c.id]; stepsDone++; return; }
      try {
        const out = []; let cursor = null;
        for (let pg = 0; pg < 20; pg++) {
          const inp = { action: 'list_comments', cardIdOrUrl: cardAri(bk, c.id), limit: 1000 }; if (cursor) inp.cursor = cursor;
          const p = await call('trelloReadCard', inp, { cache: false });
          for (const x of (p && p.comments) || []) out.push({ id: M.oid(x.id), date: x.createdAt, by: x.creator && x.creator.fullName, txt: String(x.text || '').slice(0, 2000) });
          if (!p || !p.pageInfo || !p.pageInfo.hasNextPage) break; cursor = p.pageInfo.endCursor;
        }
        // guarda tudo o que leu até agora; o modelo descarta os repetidos do histórico da janela
        B.comAntigos[c.id] = { ate: Date.now(), lista: out };
      } catch (e) { if (e && ERRMSG[e.code]) throw e; }
      stepsDone++; prog('Lendo os comentários antigos dos pedidos abertos');
    });
  }
}
async function lerEntradas(raw, old) {
  for (const bk of Object.keys(BOARDS)) {
    const B = raw.boards[bk]; const prevE = (old && old.boards && old.boards[bk] && old.boards[bk].entradas) || {};
    B.entradas = {};
    const falta = MODEL.cards.filter(c => c.open && c.bk === bk && !c.stageSince).slice(0, 150);
    stepsTotal += falta.length;
    await pool(falta, 3, async c => {
      const pv = prevE[c.id];
      if (pv && pv.list === c.listId) { B.entradas[c.id] = pv; stepsDone++; return; }
      try {
        let cursor = null, t = null, fim = false;
        for (let pg = 0; pg < 4 && !t; pg++) {
          const inp = { action: 'list_activity', cardIdOrUrl: cardAri(bk, c.id), limit: 300 }; if (cursor) inp.cursor = cursor;
          const p = await call('trelloReadCard', inp, { cache: false });
          for (const a of (p && p.activity) || []) if (a.listAfter && M.oid(a.listAfter.id) === c.listId) { t = Date.parse(a.date); break; }
          if (!p || !p.pageInfo || !p.pageInfo.hasNextPage) { fim = true; break; } cursor = p.pageInfo.endCursor;
        }
        // histórico inteiro lido e nenhum movimento para a lista: o cartão nasceu nela
        if (!t && fim) t = parseInt(c.id.slice(0, 8), 16) * 1000;
        if (t) B.entradas[c.id] = { list: c.listId, t };
      } catch (e) { if (e && ERRMSG[e.code]) throw e; }
      stepsDone++; prog('Conferindo há quanto tempo cada pedido está na etapa');
    });
  }
}
async function conferir(raw) {
  const out = { at: Date.now(), boards: {}, erro: '' };
  for (const bk of Object.keys(BOARDS)) {
    try {
      const p = await call('trelloReadCard', { action: 'list_by_board', boardIdOrUrl: BOARDS[bk].id, limit: 50 }, { cache: false });
      const lidos = new Set((raw.boards[bk].open || []).map(c => c.id));
      out.boards[bk] = (p.lists || []).map(l => {
        const id = M.oid(l.id); const st = BOARDS[bk].lists[id] || null; const ids = (l.cards || []).map(c => M.oid(c.id));
        const lido = st && M.READ_STAGES.has(st);
        return { id, nome: l.name, st, lido, trello: ids.length, faltando: lido ? (l.cards || []).filter(c => !lidos.has(M.oid(c.id))).map(c => ({ id: M.oid(c.id), nome: c.name })) : [] };
      });
    } catch (e) { out.erro = 'Não foi possível fazer a leitura de conferência agora (' + ((e && e.code) || 'erro') + ').'; }
  }
  return out;
}
function rebuild(msg) {
  if (!RAW) return;
  MODEL = M.build(RAW, P);
  prog(msg);
  $('#stHora').innerHTML = 'Atualizado em <b>' + esc(fmtDY(RAW.fetchedAt) + ' ' + fmtDT(RAW.fetchedAt).split(' ')[1]) + '</b> (Brasília)';
  $('#stFonte').innerHTML = RAW.fonte === 'cópia' ? '<i style="background:var(--amb)"></i>Cópia salva (sem Trello aqui)' : RAW.fonte === 'cópia local' ? '<i style="background:var(--amb)"></i>Última leitura (atualizando)' : '<i></i>Trello ao vivo · a cada 10 min';
  if (!msg) $('#stProg').style.display = 'none'; else $('#stProg').style.display = '';
  const cf = confResumo(); const sc = $('#stConf');
  if (sc) sc.innerHTML = !cf ? '' : cf.ok ? '<a href="#conferencia" class="cf-ok">✓ Conferido com o Trello: ' + cf.cartoes + ' cartões batem</a>' : '<a href="#conferencia" class="cf-bad">⚠ Conferência: ' + cf.problemas + ' diferença(s) com o Trello</a>';
  buildFilters(); render();
}
function showBanner(msg, code) { document.querySelectorAll('.banner.sys').forEach(x => x.remove()); const b = document.createElement('div'); b.className = 'banner sys'; b.textContent = msg; $('#main').prepend(b); }

/* ---------------- cópia compartilhada (db) ---------------- */
async function saveSnapshot() {
  if (!db || !RAW) return;
  try {
    const s = JSON.stringify(RAW); const size = 180000; const n = Math.ceil(s.length / size);
    for (let i = 0; i < n; i++) await db.doc('snap/p' + i).set({ i, n, at: RAW.fetchedAt, s: s.slice(i * size, (i + 1) * size) });
    await db.doc('snap/meta').set({ n, at: RAW.fetchedAt, windowDays: RAW.windowDays });
    await db.doc('resumo/atual').set(resumo());
  } catch (e) { console.warn('snapshot', e); }
}
/* ---------------- backup diário no Google Drive ---------------- */
const BK_FOLDER = 'Backup Central de Produção';
function bkStatus(t, folder) { const el = $('#stBackup'); if (!el) return; el.textContent = t; if (folder && /^[\w-]+$/.test(folder)) { const a = document.createElement('a'); a.href = 'https://drive.google.com/drive/folders/' + folder; a.target = '_blank'; a.rel = 'noopener'; a.textContent = ' abrir pasta'; el.appendChild(a); } }
async function backupDrive() {
  if (window.PLATAFORMA) { bkStatus('Backup no Drive: na plataforma, a cópia diária será feita pelo servidor.'); return; }
  if (!mcp || !db || !MODEL || !RAW || RAW.fonte !== 'conexão Trello') return;
  const dia = M.fmtDY(MODEL.now).split('/').reverse().join('-');
  try {
    const u = await db.doc('backup/ultimo').get();
    const last = u && u.exists ? u.data() : null;
    if (last && last.dia === dia) { bkStatus('Backup no Drive: feito hoje às ' + fmtDT(last.at).split(' ')[1] + '.', last.folder); return; }
  } catch (e) { }
  bkStatus('Backup no Drive: salvando…');
  const g = (tool, input) => mcp.callTool('Google Drive', tool, input).then(r => r.payload);
  const idOf = p => p && (p.id || (p.file && p.file.id) || (p.files && p.files[0] && p.files[0].id));
  try {
    let folder = null;
    const sr = await g('search_files', { query: "title = '" + BK_FOLDER + "' and mimeType = 'application/vnd.google-apps.folder' and trashed = false", excludeContentSnippets: true, pageSize: 5 });
    const list = (sr && (sr.files || sr.items || sr.results)) || [];
    if (list.length) folder = list[0].id;
    if (!folder) folder = idOf(await g('create_file', { title: BK_FOLDER, contentMimeType: 'application/vnd.google-apps.folder' }));
    if (!folder) throw { code: 'sem_pasta' };
    const cols = ['quadro', 'emp', 'ped', 'cli', 'vend', 'setor', 'etapa', 'lista', 'prazo', 'prim', 'nmud', 'dadd', 'mat', 'origem', 'chegou', 'pronto', 'ciclo', 'lay', 'qtd', 'entrada', 'atualiz', 'sit', 'link'];
    const cell = v => '"' + String(v == null ? '' : v).replace(/"/g, '""') + '"';
    const rows = MODEL.cards.filter(c => c.open || c.concl || c.fim);
    const csv = [cols.map(k => cell(COLS[k].h)).join(','), ...rows.map(c => cols.map(k => cell(COLS[k].csv ? COLS[k].csv(c) : COLS[k].v(c))).join(','))].join('\n');
    await g('create_file', { title: 'Pedidos ' + dia, parentId: folder, textContent: csv, contentMimeType: 'text/csv' });
    let jsonOk = true; try {await g('create_file', { title: 'Dados completos ' + dia + '.json', parentId: folder, textContent: JSON.stringify({ geradoEm: new Date(MODEL.now).toISOString(), quadros: ['FORTUNE GERAL', 'PRODUCAO EVOLUTE'], resumo: resumo(), bruto: RAW }), contentMimeType: 'application/json', disableConversionToGoogleType: true }); } catch (e) { jsonOk = false; }
    await db.doc('backup/ultimo').set({ dia, at: Date.now(), folder, linhas: rows.length, jsonOk });
    bkStatus('Backup no Drive: feito hoje às ' + fmtDT(Date.now()).split(' ')[1] + (jsonOk ? '.' : ' (só a planilha).'), folder);
  } catch (e) {
    const c = e && e.code;
    bkStatus(c === 'server_not_connected' ? 'Backup no Drive: conecte o Google Drive no claude.ai' : c === 'approval_required' ? 'Backup no Drive: aguardando sua permissão' : 'Backup no Drive: falhou (' + (c || 'erro') + '), tenta de novo na próxima abertura');
  }
}
async function loadSnapshot() {
  if (!db) return false;
  try {
    const m = await db.doc('snap/meta').get(); if (!m.exists) return false; const meta = m.data();
    let s = ''; for (let i = 0; i < meta.n; i++) { const d = await db.doc('snap/p' + i).get(); if (!d.exists || d.data().at !== meta.at) return false; s += d.data().s; }
    const r = JSON.parse(s); r.fonte = 'cópia'; return r;
  } catch (e) { return false; }
}
function resumo() {
  const out = resumo1(null); out.porQuadro = { FG: resumo1('FG', true), EV: resumo1('EV', true) }; return out;
}
function resumo1(bk, lite) {
  const m0 = MODEL; const m = Object.assign({}, m0, { open: m0.open.filter(c => !bk || c.bk === bk), cards: m0.cards.filter(c => !bk || c.bk === bk) }); const o = m.open;
  const q = k => o.filter(c => c.fila === k).length;
  const conc = m.cards.filter(c => c.concl && c.concl >= m.wStart);
  const ot = conc.filter(c => c.dueConcl != null); const oto = conc.filter(c => c.firstDue != null && c.firstKnown);
  const sect = {}; for (const c of o) for (const s of c.setores) { const x = sect[s] = sect[s] || { aberto: 0, vencido: 0, filaA: 0, filaB: 0, prod: 0 }; x.aberto++; if (c.vencido) x.vencido++; if (c.fila === 'A') x.filaA++; if (c.fila === 'B') x.filaB++; if (c.g === 'prod') x.prod++; }
  const wk = weeklySeries(m.cards);
  return {
    at: m.now, janela: m.windowDays, counts: m.counts,
    aberto: o.length, vencidos: o.filter(c => c.vencido).length, hoje: o.filter(c => c.venceHoje).length, logo: o.filter(c => c.venceLogo).length,
    filas: { A: q('A'), B: q('B'), C: q('C'), D: q('D'), Cparado: o.filter(c => c.fila === 'C' && c.parado).length },
    porGrupo: Object.fromEntries(Object.keys(GROUPS).map(g => [g, m.cards.filter(c => c.open && c.g === g).length])),
    porEtapa: Object.fromEntries(Object.keys(STAGES).map(s => [s, m.cards.filter(c => c.open && c.stage === s).length]).filter(x => x[1])),
    semPrazo: o.filter(c => c.due == null).length, semVend: o.filter(c => !c.vend).length, bloq: o.filter(c => c.bloq.length).length,
    concluidos: conc.length, noPrazoAtual: ot.filter(c => dayN(c.concl) <= dayN(c.dueConcl)).length, denAtual: ot.length, noPrazoOrig: oto.filter(c => dayN(c.concl) <= dayN(c.firstDue)).length, denOrig: oto.length,
    remarcados: m.cards.filter(c => c.nMud > 0).length, mud2: m.cards.filter(c => c.nMud >= 2).length, prorrogVencido: m.cards.filter(c => c.prorrogVencido).length, passou1o: o.filter(c => c.pareceEmDiaMasPassou).length,
    setores: sect, semanas: wk,
    acaoHoje: o.filter(c => c.sevN >= 3).sort((a, b) => b.urg - a.urg).slice(0, 40).map(c => ({ emp: c.empresa, ped: c.nums.join('/'), cli: c.cliente, vend: c.vend, set: c.setores.map(s => SECTOR_N[s]).join(','), etapa: STAGES[c.stage].n, prazo: fmtD(c.due), espera: c.esperaDU, sev: c.sev, motivo: c.alertas.map(a => a.txt).join(' | '), acao: c.acao, quem: c.quem, url: c.url, mat: MAT_N[c.mat.st], lay: c.lay.txt, mud: c.nMud, prim: fmtD(c.firstDue) })),
    filaDetalhe: o.filter(c => c.fila).map(c => ({ f: c.fila, ped: c.nums.join('/'), cli: c.cliente, vend: c.vend, set: c.setores.map(s => SECTOR_N[s]).join(','), etapa: STAGES[c.stage].n, cheg: fmtD(c.chegada), lib: fmtD(c.liberado), esp: c.esperaDU, sinceOk: !!c.stageSince, falta: c.falta.join('; '), prazo: fmtD(c.due), venc: c.vencido, parado: !!c.parado })),
    remarc: m.cards.filter(c => c.nMud >= 2 || c.prorrogVencido).slice(0, 60).map(c => ({ ped: c.nums.join('/'), cli: c.cliente, open: c.open, n: c.nMud, add: c.diasAdd, prim: fmtD(c.firstDue), atual: fmtD(c.due), mot: c.mudancas.map(x => x.motivo + (x.motivoTxt ? ': ' + x.motivoTxt.slice(0, 80) : '')).join(' | '), by: c.mudancas.map(x => x.by).join(',') })),
    estagios: stageStats(m.cards),
    vendedores: personStats(m)
  };
}

/* ---------------- filtros ---------------- */
function uniq(a) { return [...new Set(a.filter(x => x != null && x !== ''))].sort((x, y) => String(x).localeCompare(String(y), 'pt')); }
function buildFilters() {
  const cs = MODEL.cards;
  const opt = (arr, cur, all) => '<option value="">' + esc(all) + '</option>' + arr.map(v => '<option value="' + esc(v[0] != null ? v[0] : v) + '"' + ((v[0] != null ? v[0] : v) === cur ? ' selected' : '') + '>' + esc(v[1] != null ? v[1] : v) + '</option>').join('');
  const sel = (id, lab, arr, all) => '<label>' + esc(lab) + '<select data-f="' + id + '">' + opt(arr, F[id], all) + '</select></label>';
  const setores = uniq(cs.flatMap(c => c.setores)).map(s => [s, SECTOR_N[s]]);
  const etapas = Object.keys(STAGES).filter(s => cs.some(c => c.stage === s)).map(s => [s, STAGES[s].n]);
  const labels = uniq(cs.filter(c => c.open).flatMap(c => c.labels));
  $('#filters').innerHTML =
    '<label class="wide">Buscar pedido ou cliente<input data-f="q" type="search" placeholder="ex.: 19869 ou FIOTEC" value="' + esc(F.q) + '"></label>' +
    sel('emp', 'Empresa', ['Fortune', 'RMB', 'Evolute'], 'Todas') +
    sel('setor', 'Setor', setores, 'Todos') +
    sel('resp', 'Responsável (vendedor)', uniq(cs.map(c => c.vend)), 'Todos') +
    sel('etapa', 'Etapa', etapas, 'Todas') +
    sel('prazo', 'Situação do prazo', [['vencido', 'Vencido'], ['hoje', 'Vence hoje'], ['logo', 'Próximos ' + P.horizonDU + ' dias úteis'], ['ok', 'No prazo'], ['sem', 'Sem prazo']], 'Todas') +
    sel('mat', 'Material', Object.entries(MAT_N), 'Todos') +
    sel('bloq', 'Bloqueio', [['sim', 'Com bloqueio'], ['nao', 'Sem bloqueio']], 'Todos') +
    sel('etiqueta', 'Etiqueta', labels, 'Todas') +
    '<label>Produto (texto)<input data-f="prod" type="search" placeholder="ex.: caneta" value="' + esc(F.prod) + '"></label>' +
    '<label>Período: base<select data-f="base">' + opt([['entrada', 'Entrada do pedido'], ['vencimento', 'Vencimento (prazo)'], ['conclusao', 'Conclusão da produção']], F.base, 'Entrada do pedido').replace('<option value="">Entrada do pedido</option>', '') + '</select></label>' +
    '<label>De<input data-f="de" type="date" value="' + esc(F.de) + '"></label>' +
    '<label>Até<input data-f="ate" type="date" value="' + esc(F.ate) + '"></label>' +
    '<label>&nbsp;<button type="button" id="btnLimpar">Limpar filtros</button></label>';
  for (const el of document.querySelectorAll('[data-f]')) el.addEventListener(el.tagName === 'INPUT' && el.type === 'search' ? 'input' : 'change', e => { F[el.dataset.f] = el.value; render(); });
  $('#btnLimpar').onclick = () => { const q = F.quadro; F = Object.assign({}, F0); F.quadro = q; buildFilters(); render(); };
}
const dateMs = s => { if (!s) return null; const [y, m, d] = s.split('-').map(Number); return Date.UTC(y, m - 1, d) + 3 * 3600e3; };
function baseDate(c) { return F.base === 'vencimento' ? c.due : F.base === 'conclusao' ? c.concl : c.created; }
function filt(cards, opts) {
  opts = opts || {};
  const q = F.q.trim().toUpperCase();
  const de = dateMs(F.de), ate = dateMs(F.ate);
  return cards.filter(c => {
    if (F.emp && c.empresa !== F.emp) return false;
    if (F.quadro && c.bk !== F.quadro) return false;
    if (F.setor && !c.setores.includes(F.setor)) return false;
    if (F.resp && c.vend !== F.resp) return false;
    if (F.etapa && c.stage !== F.etapa) return false;
    if (F.prazo && c.situPrazo !== F.prazo) return false;
    if (F.mat && c.mat.st !== F.mat) return false;
    if (F.bloq === 'sim' && !c.bloq.length) return false;
    if (F.bloq === 'nao' && c.bloq.length) return false;
    if (F.etiqueta && !c.labels.includes(F.etiqueta)) return false;
    if (q && !(c.nome || '').toUpperCase().includes(q)) return false;
    if (F.prod && !((c.desc || '') + ' ' + c.prods.join(' ')).toUpperCase().includes(F.prod.toUpperCase())) return false;
    if (!opts.noPeriod && (de || ate)) { const t = opts.dateFn ? opts.dateFn(c) : baseDate(c); if (t == null) return false; if (de && t < de) return false; if (ate && t >= ate + DAY) return false; }
    return true;
  });
}
const periodTxt = () => (F.de || F.ate) ? ' Período (' + { entrada: 'entrada', vencimento: 'vencimento', conclusao: 'conclusão' }[F.base] + '): ' + (F.de ? fmtDY(dateMs(F.de)) : 'início') + ' a ' + (F.ate ? fmtDY(dateMs(F.ate)) : 'hoje') + '.' : '';

/* ---------------- tabelas ---------------- */
const pedidoTxt = c => c.nums.length ? c.nums.join(' / ') : '(sem nº)';
const sevHtml = s => s ? '<span class="sev ' + s + '">' + { critico: 'CRÍTICO', alto: 'ALTO', medio: 'MÉDIO', baixo: 'BAIXO' }[s] + '</span>' : '';
const link = c => safeUrl(c.url) ? '<a href="' + esc(c.url) + '" target="_blank" rel="noopener">abrir</a>' : '';
const prazoHtml = c => c.due == null ? '<span class="sev medio">sem prazo</span>' : esc(fmtD(c.due)) + (c.vencido ? ' <span class="sev critico">vencido ' + c.diasAtraso + 'du</span>' : c.venceHoje ? ' <span class="sev alto">hoje</span>' : c.venceLogo ? ' <span class="sev medio">em breve</span>' : '');
const esperaTxt = c => c.esperaDU == null ? '—' : (c.stageSince ? '' : '>') + c.esperaDU + ' du';
const inCasaG = c => ['casa', 'prod', 'concl', 'fim'].includes(c.g);
const chegouTxt = c => c.chegada ? fmtDT(c.chegada) + ' (movimentação no Trello' + (c.chegadaPor ? ', ' + c.chegadaPor : '') + ')' : !inCasaG(c) ? 'ainda não chegou' : !c.histOk ? 'antes de ' + fmtDY(MODEL.wStart) + ' (fora do histórico lido)' : 'sem registro: cartão criado em ' + fmtDY(c.created) + ' já depois do estoque';
const chegouHtml = c => c.chegada ? '<b>' + esc(fmtD(c.chegada)) + '</b> ' + esc(fmtDT(c.chegada).split(' ')[1] || '') + '<div class="note">movimentação' + (c.chegadaPor ? ' por ' + esc(c.chegadaPor) : '') + '</div>' : !inCasaG(c) ? '<span class="note">ainda não chegou</span>' : !c.histOk ? '<span class="note">antes de ' + esc(fmtD(MODEL.wStart)) + ', fora do histórico lido</span>' : '<span class="note">sem registro (cartão criado em ' + esc(fmtD(c.created)) + ' já depois do estoque)</span>';
const prontoTxt = c => c.concl ? fmtDT(c.concl) + ' (movimentação no Trello)' : (c.g === 'concl' || c.g === 'fim') ? (c.histOk ? 'sem registro' : 'antes de ' + fmtDY(MODEL.wStart) + ' (fora do histórico lido)') : 'ainda não ficou pronto';
const prontoHtml = c => c.concl ? '<b>' + esc(fmtD(c.concl)) + '</b> ' + esc(fmtDT(c.concl).split(' ')[1] || '') + '<div class="note">movimentação</div>' : '<span class="note">' + esc(prontoTxt(c)) + '</span>';
const COLS = {
  sev: { h: 'Gravidade', v: c => c.sevN, html: c => sevHtml(c.sev) },
  emp: { h: 'Empresa', v: c => c.empresa },
  ped: { h: 'Pedido', v: c => parseInt(c.nums[0] || 0, 10), html: c => '<b>' + esc(pedidoTxt(c)) + '</b>', csv: pedidoTxt },
  cli: { h: 'Cliente', v: c => c.cliente },
  setor: { h: 'Setor', v: c => c.setores.map(s => SECTOR_N[s]).join(', '), html: c => c.setores.map(s => '<span class="pill">' + esc(SECTOR_N[s]) + '</span>').join('') + (c.setorFonte === 'descrição' ? ' <span class="note">(descr.)</span>' : '') },
  etapa: { h: 'Etapa', v: c => (STAGES[c.stage] || {}).o || 99, html: c => esc(STAGES[c.stage].n), csv: c => STAGES[c.stage].n },
  prazo: { h: 'Prazo', v: c => c.due || 9e15, html: prazoHtml, csv: c => fmtDY(c.due) },
  espera: { h: 'Na etapa', v: c => c.esperaDU, html: c => esc(esperaTxt(c)), cls: 'n', csv: esperaTxt },
  motivo: { h: 'Motivo do alerta', v: c => c.alertas ? c.alertas.length : 0, html: c => (c.alertas || []).map(a => esc(a.txt)).join('<br>'), csv: c => (c.alertas || []).map(a => a.txt).join(' | ') },
  vend: { h: 'Responsável registrado', v: c => c.vend, html: c => esc(c.vend || '—') + '<div class="note">vendedor no título</div>', csv: c => c.vend },
  acao: { h: 'Próxima ação sugerida', v: c => c.acao, html: c => esc(c.acao) + (c.quem ? '<div class="note">Quem: ' + esc(c.quem) + (c.ate ? ' · até ' + esc(c.ate) : '') + '</div>' : ''), csv: c => c.acao + ' (quem: ' + c.quem + '; até ' + c.ate + ')' },
  link: { h: 'Trello', v: c => c.url, html: link, csv: c => c.url },
  mat: { h: 'Material', v: c => MAT_N[c.mat.st], html: c => esc(MAT_N[c.mat.st]) },
  lay: { h: 'Arte/layout', v: c => c.lay.txt },
  qtd: { h: 'Peças (descr.)', v: c => c.qtd || 0, html: c => c.qtd ? c.qtd.toLocaleString('pt-BR') : '—', cls: 'n' },
  ops: { h: 'Operações', v: c => c.ops, cls: 'n' },
  quadro: { h: 'Quadro', v: c => BOARDS[c.bk].nome },
  lista: { h: 'Lista no Trello', v: c => c.lista },
  entrada: { h: 'Entrada', v: c => c.created, html: c => esc(fmtD(c.created)), csv: c => fmtDY(c.created) },
  atualiz: { h: 'Última atualização', v: c => c.lastAct || 0, html: c => c.lastAct ? esc(fmtD(c.lastAct)) + (c.semAtualizDias > P.semAtualiz ? ' <span class="sev baixo">' + c.semAtualizDias + 'd</span>' : '') : '—', csv: c => fmtDY(c.lastAct) },
  bloq: { h: 'Bloqueio', v: c => c.bloq.join('; ') },
  evid: { h: 'Evidência de recebimento', v: c => c.mat.ev.join('; '), html: c => esc(c.mat.ev.join('; ') || 'nenhuma') },
  cheg: { h: 'Chegada do material', v: c => c.chegada || 0, html: c => c.chegada ? esc(fmtD(c.chegada)) + '<div class="note">' + bdBetween(c.chegada, c.inicio && c.inicio > c.chegada ? c.inicio : MODEL.now) + ' du desde</div>' : '<span class="note">sem data no histórico</span>', csv: c => fmtDY(c.chegada) },
  lib: { h: 'Liberado p/ produção', v: c => c.liberado || 0, html: c => c.liberado ? esc(fmtD(c.liberado)) + '<div class="note">' + c.desdeLiberadoDU + ' du aguardando</div>' : '<span class="note">não entrou em "aguardando produção" no período</span>', csv: c => fmtDY(c.liberado) },
  falta: { h: 'O que falta', v: c => (c.falta || []).join('; '), html: c => esc((c.falta || []).join('; ') || (c.fila === 'A' ? 'Nada registrado: pronto para produzir' : '')) },
  inicio: { h: 'Início produção', v: c => c.inicio || 0, html: c => esc(fmtD(c.inicio)) },
  prim: { h: '1º prazo registrado', v: c => c.firstDue || 0, html: c => esc(fmtD(c.firstDue)) + (c.firstDue != null && !c.firstKnown ? '<div class="note">1º visto no período</div>' : ''), csv: c => fmtDY(c.firstDue) },
  ant: { h: 'Prazo anterior', v: c => c.prevDue || 0, html: c => esc(fmtD(c.prevDue)), csv: c => fmtDY(c.prevDue) },
  atual: { h: 'Prazo atual', v: c => c.due || 0, html: c => esc(fmtD(c.due)), csv: c => fmtDY(c.due) },
  nmud: { h: 'Alterações', v: c => c.nMud, cls: 'n' },
  dadd: { h: 'Dias adicionados', v: c => c.diasAdd, html: c => (c.diasAdd > 0 ? '+' : '') + c.diasAdd, cls: 'n' },
  ultmud: { h: 'Última alteração', v: c => c.mudancas.length ? c.mudancas[c.mudancas.length - 1].t : 0, html: c => { const x = c.mudancas[c.mudancas.length - 1]; return x ? esc(fmtDT(x.t)) + '<div class="note">' + esc(x.by || '') + '</div>' : '—'; }, csv: c => { const x = c.mudancas[c.mudancas.length - 1]; return x ? fmtDT(x.t) + ' ' + (x.by || '') : ''; } },
  motmud: { h: 'Motivo registrado', v: c => c.mudancas.map(x => x.motivo).join('; '), html: c => c.mudancas.map(x => esc(x.motivo) + (x.motivoTxt ? ' <span class="note">"' + esc(x.motivoTxt.slice(0, 90)) + '"</span>' : '')).join('<br>') || '—' },
  conc: { h: 'Conclusão produção', v: c => c.concl || 0, html: c => esc(fmtD(c.concl)), csv: c => fmtDY(c.concl) },
  origem: { h: 'Origem do material', v: c => M.ORIG_N[c.origem.k], html: c => '<span class="pill og-' + c.origem.k + '" title="' + esc(c.origem.ev) + '">' + esc(M.ORIG_N[c.origem.k].replace('Chegou de fornecedor/transportadora', 'Fornecedor')) + (c.origem.prov ? '?' : '') + '</span>', csv: c => M.ORIG_N[c.origem.k] + ' (' + c.origem.ev + ')' },
  chegou: { h: 'Material chegou em', v: c => c.chegada || 0, html: c => chegouHtml(c), csv: c => chegouTxt(c) },
  embalado: { h: 'Embalado em', v: c => c.embalado || 0, html: c => c.embalado ? esc(fmtDT(c.embalado)) + '<div class="note">' + esc(c.embaladoPor || '') + '</div>' : '<span class="note">—</span>', csv: c => c.embalado ? fmtDT(c.embalado) : '' },
  pronto: { h: 'Pronto produção em', v: c => c.concl || 0, html: c => prontoHtml(c), csv: c => prontoTxt(c) },
  ciclo: { h: 'Chegada → pronto', v: c => (c.chegada && c.concl) ? bdBetween(c.chegada, c.concl) : -1, html: c => (c.chegada && c.concl) ? bdBetween(c.chegada, c.concl) + ' du' : '—', cls: 'n', csv: c => (c.chegada && c.concl) ? bdBetween(c.chegada, c.concl) : '' },
  nacasa: { h: 'Na casa há', v: c => c.chegada ? bdBetween(c.chegada, MODEL.now) : (c.histOk ? -1 : 999), html: c => c.chegada ? '<b>' + bdBetween(c.chegada, MODEL.now) + ' du</b>' : (!c.histOk ? 'mais de ' + bdBetween(MODEL.wStart, MODEL.now) + ' du' : '—'), cls: 'n', csv: c => c.chegada ? bdBetween(c.chegada, MODEL.now) : '' },
  pedido: { h: 'Pedido', v: c => parseInt(c.nums[0] || 0, 10), html: c => '<b>' + esc(pedidoTxt(c)) + '</b> ' + esc(c.cliente) + '<div class="note">' + esc(c.empresa) + (c.vend ? ' · ' + esc(c.vend) : '') + '</div>', csv: c => pedidoTxt(c) + ' - ' + c.cliente },
  motivo1: { h: 'Por quê', v: c => (c.alertas || [])[0] ? c.alertas[0].txt : '', html: c => { const a = (c.alertas || [])[0]; return a ? esc(a.txt.split(';')[0]) + (c.alertas.length > 1 ? ' <span class="note">+' + (c.alertas.length - 1) + '</span>' : '') : ''; } },
  prevcheg: { h: 'Previsão de chegada', v: c => c.prevCheg ? c.prevCheg.day : 9e9, html: c => c.prevCheg ? esc(fmtD(M.dayStart(c.prevCheg.day) + 12 * 3600e3)) + '<div class="note">' + esc(c.prevCheg.txt) + '</div>' : '—', csv: c => c.prevCheg ? fmtDY(M.dayStart(c.prevCheg.day) + 12 * 3600e3) : '' },
  crdia: { h: 'Dia', v: c => c._dia }, crord: { h: 'Ordem', v: c => c._ord, cls: 'n' }, crrisco: { h: 'Risco', v: c => c._risco + (c._fut ? (c._risco ? '; ' : '') + 'depende da chegada do material' : '') },
  coment: { h: 'Comentário', v: c => c.coment.ev ? c.coment.ev.t : 0, html: c => c.coment.ev ? '<span class="note">' + esc(fmtD(c.coment.ev.t)) + (c.coment.ev.by ? ' · ' + esc(c.coment.ev.by) : '') + '</span><div>"' + esc(c.coment.ev.txt.slice(0, 140)) + '"</div>' : '—', csv: c => c.coment.ev ? fmtDY(c.coment.ev.t) + ' ' + (c.coment.ev.by || '') + ': ' + c.coment.ev.txt : '' },
  pessoas: { h: 'Fazendo / ajudando', v: c => pessoasTxt(c).fz, html: c => { const t = pessoasTxt(c); return (t.fz ? esc(t.fz) : '<span class="note">—</span>') + (t.aj ? '<div class="note">ajuda: ' + esc(t.aj) + '</div>' : ''); }, csv: c => { const t = pessoasTxt(c); return t.fz + (t.aj ? ' (ajuda: ' + t.aj + ')' : ''); } },
  aguarda: { h: 'Aguardando', v: c => c.aguarda || '' },
  pago: { h: 'Pagamento', v: c => c.pay.block ? 'Pendente' : c.pagoEv ? 'Pago' : 'Sem registro', html: c => c.pay.block ? '<span class="sev alto">Pendente</span>' : c.pagoEv ? 'Pago<div class="note">' + esc(c.pagoEv) + '</div>' : '<span class="note">sem registro</span>', csv: c => c.pay.block ? 'Pendente' : c.pagoEv || 'Sem registro' },
  saida: { h: 'Saída', v: c => c.saida ? (M.SAIDA_N[c.saida.tipo] || c.saida.tipo) : '', html: c => c.saida ? esc(M.SAIDA_N[c.saida.tipo] || c.saida.tipo) + '<div class="note">pela ' + esc(c.saida.fonte === 'comentário' ? 'comentário' : c.saida.fonte === 'arquivado' ? 'cartão arquivado' : 'lista Finalizados') + '</div>' : '—' },
  saidaem: { h: 'Saiu em', v: c => c.saida ? c.saida.t || 0 : 0, html: c => c.saida && c.saida.t ? esc(fmtD(c.saida.t)) : '—', csv: c => c.saida ? fmtDY(c.saida.t) : '' },
  entrouch: { h: 'Entrou em Material chegou', v: c => c._ech ? c._ech.t : ((c.entrouChegou || [])[0] || {}).t || 0, html: c => { const x = c._ech || (c.entrouChegou || [])[(c.entrouChegou || []).length - 1]; return x ? esc(fmtDT(x.t)) + '<div class="note">' + esc((x.by || '') + (x.fromN ? ' · veio de ' + x.fromN : '')) + '</div>' : '—'; }, csv: c => { const x = c._ech || (c.entrouChegou || [])[0]; return x ? fmtDT(x.t) : ''; } },
  pulou: { h: 'Chegou por', v: c => c.chegada || 0, html: c => c.chegada ? esc(fmtDT(c.chegada)) + '<div class="note">' + esc((c.chegadaPor || '') + ' · de "' + (c.chegadaDe && STAGES[c.chegadaDe] ? STAGES[c.chegadaDe].n : '') + '" direto para "' + (c.chegadaLista || '') + '"') + '</div>' : '—', csv: c => fmtDT(c.chegada) },
  logist: { h: 'Transporte do material', v: c => c.logist ? c.logist.k : '', html: c => c.logist && c.logist.k ? '<span class="pill lg-' + c.logist.k + '">' + esc(M.LOG_N[c.logist.k]) + '</span><div class="note">' + esc(c.logist.fonte) + (c.logist.txt && c.logist.fonte.startsWith('coment') ? ': "' + esc(String(c.logist.txt).slice(0, 90)) + '"' : '') + '</div>' : '<span class="note">sem informação</span>', csv: c => c.logist && c.logist.k ? M.LOG_N[c.logist.k] : '' },
  prevst: { h: 'Previsão x hoje', v: c => c._pv ? c._pv.ord : 9, html: c => c._pv ? '<span class="sev ' + c._pv.cls + '">' + esc(c._pv.txt) + '</span>' : '—', csv: c => c._pv ? c._pv.txt : '' },
  mvtipo: { h: 'Movimento', v: c => MV_N[c._mv.tipo], html: c => '<span class="sev ' + (c._mv.tipo === 'pulou' ? 'critico' : c._mv.tipo === 'saiu' ? 'medio' : 'baixo') + '">' + esc(MV_N[c._mv.tipo]) + '</span>' },
  mvquando: { h: 'Quando', v: c => c._mv.t, html: c => esc(fmtDT(c._mv.t)), csv: c => fmtDY(c._mv.t) + ' ' + fmtDT(c._mv.t).split(' ')[1] },
  mvquem: { h: 'Quem moveu', v: c => c._mv.by, html: c => esc(c._mv.by) + (c._mv.fora ? '<div class="note" style="color:var(--bad,#b42318)">fora da regra</div>' : '') },
  mvde: { h: 'De', v: c => c._mv.de }, mvpara: { h: 'Para', v: c => c._mv.para },
  mvdur: { h: 'Ficou no estoque', v: c => c._mv.dur || -1, html: c => c._mv.dur != null ? esc(durTxt(c._mv.dur)) : '<span class="note">—</span>', cls: 'n', csv: c => c._mv.dur != null ? durTxt(c._mv.dur) : '' },
  etst: { h: 'Etapa', v: c => (ETP_N[c._et.st] || c._et.st), html: c => '<span class="pill">' + esc(ETP_N[c._et.st] || c._et.st) + '</span>' },
  etini: { h: 'Entrou', v: c => c._et.ini, html: c => esc(fmtDT(c._et.ini)) + '<div class="note">' + esc((STAGES[c._et.de] ? 'de ' + STAGES[c._et.de].n : '') + (c._et.porIni ? ' · ' + c._et.porIni : '')) + '</div>', csv: c => fmtDT(c._et.ini) },
  etfim: { h: 'Saiu', v: c => c._et.fim || 9e15, html: c => c._et.fim ? esc(fmtDT(c._et.fim)) + '<div class="note">para ' + esc(STAGES[c._et.para] ? STAGES[c._et.para].n : '?') + (c._et.porFim ? ' · ' + esc(c._et.porFim) : '') + '</div>' : '<span class="note">ainda nesta etapa</span>', csv: c => c._et.fim ? fmtDT(c._et.fim) : '' },
  etpara: { h: 'Foi para', v: c => c._et.para ? (STAGES[c._et.para] || {}).n || '' : '', csv: c => c._et.para ? (STAGES[c._et.para] || {}).n || '' : 'ainda nesta etapa' },
  etdur: { h: 'Tempo corrido', v: c => (c._et.fim || MODEL.now) - c._et.ini, html: c => esc(durTxt((c._et.fim || MODEL.now) - c._et.ini)) + (c._et.fim ? '' : '<div class="note">até agora</div>'), cls: 'n', csv: c => ((((c._et.fim || MODEL.now) - c._et.ini) / 36e5).toFixed(1) + ' h').replace('.', ',') },
  etutil: { h: 'Horas úteis', v: c => M.horasUteis(c._et.ini, c._et.fim || MODEL.now), html: c => esc(hUt(M.horasUteis(c._et.ini, c._et.fim || MODEL.now))), cls: 'n', csv: c => hUt(M.horasUteis(c._et.ini, c._et.fim || MODEL.now)) },
  stini: { h: 'Entrou em produção', v: c => c._st.ini, html: c => esc(fmtDT(c._st.ini)) + '<div class="note">' + esc(c._st.porIni || '') + '</div>', csv: c => fmtDT(c._st.ini) },
  stfim: { h: 'Saiu de produção', v: c => c._st.fim || 9e15, html: c => c._st.fim ? esc(fmtDT(c._st.fim)) + '<div class="note">' + esc(STAGES[c._st.para] ? STAGES[c._st.para].n : '') + '</div>' : '<span class="note">ainda em produção</span>', csv: c => c._st.fim ? fmtDT(c._st.fim) : '' },
  stdur: { h: 'Tempo em produção', v: c => (c._st.fim || MODEL.now) - c._st.ini, html: c => esc(durTxt((c._st.fim || MODEL.now) - c._st.ini)) + (c._st.fim ? '' : '<div class="note">até agora</div>'), cls: 'n', csv: c => durTxt((c._st.fim || MODEL.now) - c._st.ini) },
  rgt: { h: 'Registrado em', v: c => c._rg.t, html: c => esc(fmtDT(c._rg.t)) + (c._rg.por ? '<div class="note">por ' + esc(c._rg.por) + '</div>' : ''), csv: c => fmtDT(c._rg.t) },
  rgquem: { h: 'Quem fez', v: c => rgPessoas(c._rg), html: c => c._rg.pessoas.map(p => p.papel === 'ajudante' ? '<span class="note">' + esc(p.nome) + ' (ajudante)</span>' : '<b>' + esc(p.nome) + '</b>').join(', '), csv: c => rgPessoas(c._rg) },
  rgqtd: { h: 'Quantidade', v: c => c._rg.qtd, html: c => esc(c._rg.qtd.toLocaleString('pt-BR')) + (c._rg.produto ? ' <span class="note">' + esc(c._rg.produto) + '</span>' : ''), cls: 'n', csv: c => c._rg.qtd + (c._rg.produto ? ' ' + c._rg.produto : '') },
  rgtec: { h: 'Técnica', v: c => c._rg.tec.map(s => SECTOR_N[s]).join(', '), html: c => c._rg.tec.length ? c._rg.tec.map(s => '<span class="pill">' + esc(SECTOR_N[s]) + '</span>').join('') + (c._rg.cores ? ' <span class="note">' + c._rg.cores + ' cor' + (c._rg.cores > 1 ? 'es' : '') + '</span>' : '') + (c._rg.tecFonte === 'cartão' ? '<div class="note">técnica do cartão</div>' : '') : '<span class="note">não informada</span>', csv: c => c._rg.tec.map(s => SECTOR_N[s]).join(', ') },
  rgdur: { h: 'Tempo (PRODUÇÃO: → FEITO:)', v: c => c._rg.dur, html: c => c._rg.dur != null ? esc(durTxt(c._rg.dur)) + '<div class="note">' + esc(hUt(M.horasUteis(c._rg.ini, c._rg.t))) + ' úteis · início ' + esc(fmtDT(c._rg.ini).slice(-5)) + '</div>' : '<span class="note">sem PRODUÇÃO:</span>', cls: 'n', csv: c => c._rg.dur != null ? durTxt(c._rg.dur) : '' },
  rgtxt: { h: 'Comentário', v: c => c._rg.txt, html: c => '<span class="note">"' + esc(c._rg.txt.slice(0, 120)) + '"</span>' },
  oper: { h: 'Quem fez', v: c => c.operador || '', html: c => (c._rgs || []).length ? c._rgs.map(r => esc(rgPessoas(r)) + ' <span class="note">' + r.qtd.toLocaleString('pt-BR') + (r.tec.length ? ' ' + esc(r.tec.map(s => SECTOR_N[s]).join('/')) : '') + '</span>').join('<br>') : c.operador || c.ajudante ? esc(c.operador || '—') + (c.ajudante ? '<div class="note">ajudante: ' + esc(c.ajudante) + '</div>' : '') : '<span class="note">sem registro "FEITO:"</span>', csv: c => (c._rgs || []).length ? c._rgs.map(rgPessoas).join(' | ') : [c.operador, c.ajudante].filter(Boolean).join(' + ') },
  sit: { h: 'Situação', v: c => c.open ? GROUPS[c.g] : (c.fim ? 'Finalizado' : c.closedAt ? 'Arquivado' : GROUPS[c.g]) }
};
function table(id, cards, colKeys, opts) {
  opts = opts || {};
  const st = sorts[id] || opts.sort || null;
  let rows = cards.slice();
  if (st) { const col = COLS[st.k]; rows.sort((a, b) => { const x = col.v(a), y = col.v(b); const r = (typeof x === 'number' && typeof y === 'number') ? x - y : String(x == null ? '' : x).localeCompare(String(y == null ? '' : y), 'pt', { numeric: true }); return st.d * r; }); }
  const lim = opts.limit || 400; const more = rows.length > lim;
  const shown = rows.slice(0, lim);
  const h = '<div class="scroll"><table class="stack" data-t="' + id + '"><thead><tr>' + colKeys.map(k => '<th data-k="' + k + '"' + (st && st.k === k ? ' aria-sort="' + (st.d > 0 ? 'ascending' : 'descending') + '"' : '') + '>' + esc(COLS[k].h) + '</th>').join('') + '</tr></thead><tbody>' +
    (shown.length ? shown.map(c => '<tr class="click" data-id="' + esc(c.id) + '">' + colKeys.map(k => '<td class="' + (COLS[k].cls || '') + '">' + (COLS[k].html ? COLS[k].html(c) : esc(COLS[k].v(c))) + '</td>').join('') + '</tr>').join('') : '<tr><td colspan="' + colKeys.length + '" class="note">Nenhum pedido com estes filtros.</td></tr>') +
    '</tbody></table></div>' + (more ? '<p class="note">Mostrando ' + lim + ' de ' + rows.length + '. Use os filtros ou exporte o CSV para ver todos.</p>' : '');
  TABLES[id] = { rows, colKeys, csvCols: opts.csv ? FULLCSV : colKeys, title: opts.title || id };
  return h;
}
const TABLES = {};
const FULLCSV = ['emp', 'ped', 'cli', 'vend', 'setor', 'etapa', 'lista', 'prazo', 'prim', 'nmud', 'mat', 'origem', 'chegou', 'pronto', 'lay', 'qtd', 'motivo', 'acao', 'link'];
function csvOf(id) {
  const t = TABLES[id]; if (!t) return '';
  const cell = v => '"' + String(v == null ? '' : v).replace(/"/g, '""') + '"';
  const ck = t.csvCols || t.colKeys; return [ck.map(k => cell(COLS[k].h)).join(';'), ...t.rows.map(c => ck.map(k => cell(COLS[k].csv ? COLS[k].csv(c) : COLS[k].v(c))).join(';'))].join('\n');
}
async function exportCsv(id) {
  const s = '﻿' + csvOf(id); const name = 'painel-' + id + '-' + fmtDY(Date.now()).replace(/\//g, '-') + '.csv';
  if (dl) { try { await dl.save({ filename: name, data: s }); return; } catch (e) { try { await dl.save({ filename: name, data: new Blob([s], { type: 'text/csv' }) }); return; } catch (e2) { } } }
  try { await navigator.clipboard.writeText(s); toast('Tabela copiada (CSV). Cole no Excel ou Planilhas.'); } catch (e) { toast('Não foi possível exportar nesta visualização.'); }
}
function toast(m) { $('#stMsg').textContent = m; $('#stProg').style.display = ''; setTimeout(() => { if (!loading) $('#stMsg').textContent = ''; }, 5000); }
const csvBtn = (id, label) => !pode('exportar') ? '' : '<button type="button" data-csv="' + id + '">' + esc(label || 'Exportar tabela filtrada (CSV)') + '</button>';

/* ---------------- drill-down e detalhe ---------------- */
// troca emp+ped+cli+vend por uma coluna só e corta o excesso de colunas nas listas
function compactCols(cols) { let out = []; for (const k of cols) { if (['emp', 'cli', 'vend', 'link', 'quadro'].includes(k)) continue; out.push(k === 'ped' ? 'pedido' : k); } if (!out.includes('pedido')) out.unshift('pedido'); return [...new Set(out)].slice(0, 7); }
function openList(title, cards, cols) {
  $('#dlg').classList.remove('drawer'); if ($('#dlg').open) $('#dlg').close();
  $('#dlgT').textContent = title + ' (' + cards.length + ')';
  $('#dlgB').innerHTML = table('drill', cards, compactCols(cols || ['sev', 'pedido', 'etapa', 'prazo', 'motivo1']), { title, sort: { k: 'prazo', d: 1 }, csv: true });
  $('#dlgCsv').style.display = pode('exportar') ? '' : 'none'; $('#dlgCsv').onclick = () => exportCsv('drill');
  if (!$('#dlg').open) $('#dlg').showModal();
}
function openCard(id) {
  const c = MODEL.cards.find(x => x.id === id); if (!c) return;
  if ($('#dlg').open) $('#dlg').close(); $('#dlg').classList.add('drawer');
  $('#dlgT').textContent = 'Pedido ' + pedidoTxt(c);
  $('#dlgCsv').style.display = 'none';
  const tl = [...c.moves.map(m => ({ t: m.t, s: 'Movido de "' + m.fromN + '" para "' + m.toN + '"' + (m.by ? ' por ' + m.by : '') })), ...c.dues.map(d => ({ t: d.t, s: 'Prazo ' + (d.due ? 'definido para ' + fmtDY(d.due) : 'removido') + (d.by ? ' por ' + d.by : '') })), ...c.comments.map(x => ({ t: x.t, s: 'Comentário' + (x.by ? ' de ' + x.by : '') + ': "' + x.txt + '"' }))].sort((a, b) => b.t - a.t);
  const kv = [['Empresa / quadro', c.empresa + ' · ' + BOARDS[c.bk].nome], ['Lista atual', c.lista + ' → ' + STAGES[c.stage].n + ' (' + GROUPS[c.g] + ')'], ['Vendedor (título)', c.vend || '—'], ['Membros do cartão', c.members.join(', ') || '—'], ['Prazo atual', c.due ? fmtDY(c.due) + (c.dueComplete ? ' (marcado concluído)' : '') : 'sem prazo'], ['1º prazo registrado', c.firstDue ? fmtDY(c.firstDue) + (c.firstKnown ? '' : ' (primeiro visto no período; pode haver anterior)') : '—'], ['Alterações de prazo', c.nMud + (c.nMud ? ' (+' + c.diasAdd + ' dias)' : '')], ['Origem do material', M.ORIG_N[c.origem.k] + ' (' + c.origem.ev + (c.origem.prov ? ', provável' : '') + ')'], ['Material chegou em', chegouTxt(c)], ['Ficou pronto em', prontoTxt(c)], ['Material', MAT_N[c.mat.st] + (c.mat.ev.length ? ': ' + c.mat.ev.join('; ') : '')], ['Arte/layout', c.lay.txt], ['Pagamento', c.pay.txt || (c.cf.Pagamento || c.cf.PAGAMENTO || '—')], ['Bloqueios', c.bloq.join('; ') || '—'], ['Setores', c.setores.map(s => SECTOR_N[s]).join(', ') + ' (fonte: ' + c.setorFonte + ')'], ['Itens (descrição)', c.prods.join('; ') || '—'], ['Peças somadas', c.qtd ? c.qtd + (c.partialDone ? ' (há itens marcados como prontos na descrição)' : '') : '—'], ['Etiquetas', c.labels.join(', ') || '—'], ['Setor responsável', (function () { const p = window.Equipe.pessoasDe(eqAtual(), c); return (p.grupos.map(g => g.nome + ' (' + g.resp.join(', ') + ')').join('; ') || 'Sem equipe definida para ' + c.setores.map(x => SECTOR_N[x]).join(', ')); })()], ['Fazendo / ajudando', (function () { const t = pessoasTxt(c); return (t.fz ? 'Fazendo: ' + t.fz : 'Ninguém registrado fazendo') + (t.aj ? ' · Ajudando: ' + t.aj : ''); })()], ['O que foi feito (FEITO:)', (function () { const r = window.Equipe.registrosDe(eqAtual(), c); return r.length ? r.map(x => fmtDT(x.t) + ': ' + rgPessoas(x) + ' · ' + x.qtd + (x.produto ? ' ' + x.produto : '') + (x.tec.length ? ' · ' + x.tec.map(t => SECTOR_N[t]).join('/') : '')).join(' | ') : 'Nenhum comentário FEITO: neste cartão'; })()], ['Leitura dos comentários', M.COM_N[c.coment.sit] + (c.coment.ev ? ': "' + c.coment.ev.txt.slice(0, 160) + '" (' + fmtDT(c.coment.ev.t) + (c.coment.ev.by ? ', ' + c.coment.ev.by : '') + ')' : '') + (c.coment.n ? ' · ' + c.coment.n + ' comentário(s) no período' : '')], ['Situação real', c.status2 === 'produzir' ? 'A produzir' : c.status2 === 'embalar' ? 'Gravado, aguardando embalar (ainda não conta como pronto)' : c.status2 === 'feito_coment' ? 'Comentário indica que já foi feito; cartão não foi movido' : c.status2 === 'pronto' ? 'Pronto, aguardando ' + (c.aguarda || 'saída').toLowerCase() : c.status2 === 'concluido' ? 'Concluído: ' + (M.SAIDA_N[c.saida.tipo] || c.saida.tipo) + (c.saida.t ? ' em ' + fmtDY(c.saida.t) : '') : '—'], ['Entrada', fmtDT(c.created)], ['Chegada do material', fmtDT(c.chegada)], ['Liberado p/ produção', fmtDT(c.liberado)], ['Início da produção', fmtDT(c.inicio)], ['Conclusão da produção', fmtDT(c.concl)], ['Finalizado', fmtDT(c.fim)], ['Histórico', c.histOk ? 'completo (cartão criado dentro do período lido)' : 'parcial: cartão criado antes de ' + fmtDY(MODEL.wStart)]];
  const FLOW = Object.keys(STAGES).filter(s => STAGES[s].o != null && ['pre', 'casa', 'prod', 'concl', 'fim'].includes(STAGES[s].g) && s !== 'pendencia_merc').sort((a, b) => STAGES[a].o - STAGES[b].o);
  const ci = FLOW.indexOf(c.stage);
  const head = '<div class="fh">' + avHtml(c.vend || c.cliente, 'lg') + '<span><b>' + esc(c.cliente || c.nome) + '</b><small>' + esc(c.empresa) + ' · ' + esc(c.vend || 'sem vendedor') + ' · ' + esc(STAGES[c.stage].n) + '</small></span></div>' +
    '<div class="steps" aria-label="Posição no fluxo">' + FLOW.map((s, i) => '<i class="' + (i < ci ? 'on' : i === ci ? 'cur' : '') + '" title="' + esc(STAGES[s].n) + '"></i>').join('') + '</div><div class="stepl"><span>Entrada</span><span>' + (ci < 0 ? esc(STAGES[c.stage].n) + ' (fora do fluxo principal)' : 'Etapa ' + (ci + 1) + ' de ' + FLOW.length) + '</span><span>Finalizado</span></div>' +
    '<div class="kpis" style="grid-template-columns:repeat(3,1fr)"><div class="kpi"><span class="l">Prazo</span><span class="v" style="font-size:26px">' + (c.due ? esc(fmtD(c.due)) : '—') + '</span><span class="k">' + (c.vencido ? c.diasAtraso + ' dias úteis de atraso' : c.venceHoje ? 'vence hoje' : c.due ? 'no prazo' : 'sem prazo') + '</span></div><div class="kpi"><span class="l">Na etapa</span><span class="v" style="font-size:26px">' + esc(esperaTxt(c)) + '</span><span class="k">dias úteis</span></div><div class="kpi"><span class="l">Remarcações</span><span class="v" style="font-size:26px">' + c.nMud + '</span><span class="k">' + (c.nMud ? '+' + c.diasAdd + ' dias no total' : 'prazo nunca alterado') + '</span></div></div>';
  $('#dlgB').innerHTML = head + (c.alertas && c.alertas.length ? '<div class="panel" style="margin-bottom:10px">' + c.alertas.map(a => sevHtml(a.sev) + ' ' + esc(a.txt)).join('<br>') + '<p><b>Ação sugerida:</b> ' + esc(c.acao) + ' · Quem: ' + esc(c.quem) + ' · Até: ' + esc(c.ate) + '</p></div>' : '') +
    '<p>' + (safeUrl(c.url) ? '<a href="' + esc(c.url) + '" target="_blank" rel="noopener">Abrir o cartão no Trello</a>' : '') + '</p>' +
    '<dl class="kv">' + kv.map(([k, v]) => '<dt>' + esc(k) + '</dt><dd>' + esc(v) + '</dd>').join('') + '</dl>' +
    '<h3>Linha do tempo no período lido</h3><ul class="tl" id="tl">' + (tl.map(x => '<li><b>' + esc(fmtDT(x.t)) + '</b> · ' + esc(x.s) + '</li>').join('') || '<li class="note">Sem eventos no período.</li>') + '</ul>' +
    '<h3>Links e anexos</h3><ul class="tl" id="lnk">' + (c.links.length ? c.links.map(u => '<li>' + (safeUrl(u) ? '<a href="' + esc(u) + '" target="_blank" rel="noopener">' + esc(u.replace(/^https?:\/\//, '').slice(0, 70)) + '</a>' : esc(u)) + ' <span class="note">(descrição)</span></li>').join('') : '<li class="note">Nenhum link na descrição.</li>') + '</ul>' +
    (mcp ? '<p><button type="button" id="btnAnexos">Ver anexos e links do cartão</button> <button type="button" id="btnHist">Carregar histórico completo</button></p>' : '');
  const ba = $('#btnAnexos'); if (ba) ba.onclick = async () => { ba.disabled = true; ba.textContent = 'Carregando…'; try { const p = await call('trelloReadCard', { action: 'list_attachments', cardIdOrUrl: cardAri(c.bk, c.id), limit: 50 }); const at = (p && p.attachments) || []; $('#lnk').innerHTML += at.map(a => '<li>' + (safeUrl(a.url) ? '<a href="' + esc(a.url) + '" target="_blank" rel="noopener">' + esc(a.name || a.fileName || 'anexo') + '</a>' : esc(a.name || '')) + ' <span class="note">(' + esc(a.isUpload ? 'arquivo' : 'link') + (a.createdAt ? ', ' + fmtDT(Date.parse(a.createdAt)) : '') + ')</span></li>').join('') || '<li class="note">Sem anexos.</li>'; ba.textContent = at.length + ' anexos'; } catch (e) { ba.textContent = 'Falha ao carregar anexos'; } };
  const bh = $('#btnHist'); if (bh) bh.onclick = async () => {
    bh.disabled = true; bh.textContent = 'Carregando…';
    try {
      let cursor = null; const items = [];
      for (let i = 0; i < 6; i++) { const inp = { action: 'list_activity', cardIdOrUrl: cardAri(c.bk, c.id), limit: 50 }; if (cursor) inp.cursor = cursor; const p = await call('trelloReadCard', inp); for (const a of p.activity || []) items.push(a); if (!p.pageInfo || !p.pageInfo.hasNextPage) break; cursor = p.pageInfo.endCursor; }
      $('#tl').innerHTML = items.map(a => { const t = Date.parse(a.date); let s = a.displayKey || a.type; if (a.listAfter) s = 'Movido de "' + (a.listBefore || {}).name + '" para "' + a.listAfter.name + '"'; else if ('dueDate' in a) s = 'Prazo: ' + (a.dueDate ? fmtDY(Date.parse(a.dueDate)) : 'removido'); else if (a.commentText) s = 'Comentário: "' + a.commentText.slice(0, 300) + '"'; else if (a.attachment) s = 'Anexo: ' + (a.attachment.name || ''); else if (a.member) s = 'Membro: ' + (a.member.fullName || ''); return '<li><b>' + esc(fmtDT(t)) + '</b> · ' + esc(s) + (a.creator ? ' <span class="note">(' + esc(a.creator.fullName) + ')</span>' : '') + '</li>'; }).join('');
      bh.textContent = 'Histórico completo carregado (' + items.length + ' eventos)';
    } catch (e) { bh.textContent = 'Falha ao carregar: ' + ((e && e.code) || ''); }
  };
  if (!$('#dlg').open) $('#dlg').showModal();
}

/* ---------------- gráficos ---------------- */
const PAL = ['var(--acc)', 'var(--ink)', '#b8aea6', '#7d8c6a', '#c49a3f', '#6b7fa8', '#a3667a', '#5f9a91'];
const AVC = ['#c4673f', '#7c5cbf', '#3f8f6b', '#4a86c5', '#b5476b', '#8a7a2e', '#2f7f8a', '#a15c2f'];
const avCor = n => { let h = 0; for (const ch of String(n || '')) h = (h * 31 + ch.charCodeAt(0)) >>> 0; return AVC[h % AVC.length]; };
const iniciais = n => { const p = String(n || '?').trim().split(/\s+/); return ((p[0] || '?')[0] + (p.length > 1 ? p[p.length - 1][0] : (p[0][1] || ''))).toUpperCase(); };
const avHtml = (n, cls) => '<span class="av ' + (cls || '') + '" style="background:' + avCor(n) + '" aria-hidden="true">' + esc(iniciais(n)) + '</span>';
function barSvg(el, cats, series, opts) {
  opts = opts || {};
  const draw = () => {
    const W = el.clientWidth, H = el.clientHeight; if (!W || !H) return;
    const pl = 34, pr = 8, pt = 10, pb = 34; const iw = W - pl - pr, ih = H - pt - pb;
    const stacked = !!opts.stacked;
    const max = Math.max(1, ...cats.map((_, i) => stacked ? series.reduce((s, se) => s + (se.vals[i] || 0), 0) : Math.max(...series.map(se => se.vals[i] || 0))));
    const bw = iw / cats.length; const inner = stacked ? bw * 0.7 : bw * 0.8 / series.length;
    let s = '';
    const ticks = 4; for (let k = 0; k <= ticks; k++) { const v = Math.round(max * k / ticks); const y = pt + ih - ih * v / max; s += '<line x1="' + pl + '" x2="' + (W - pr) + '" y1="' + y + '" y2="' + y + '" stroke="var(--line)"/><text x="' + (pl - 4) + '" y="' + (y + 4) + '" font-size="11" text-anchor="end" fill="var(--mut)">' + v + '</text>'; }
    cats.forEach((cat, i) => {
      let acc = 0;
      series.forEach((se, j) => {
        const v = se.vals[i] || 0; const h = ih * v / max;
        const x = stacked ? pl + bw * i + (bw - inner) / 2 : pl + bw * i + bw * 0.1 + inner * j;
        const y = pt + ih - h - (stacked ? ih * acc / max : 0);
        s += '<rect data-i="' + i + '" data-j="' + j + '" x="' + x.toFixed(1) + '" y="' + y.toFixed(1) + '" width="' + Math.max(1, inner - 1).toFixed(1) + '" height="' + Math.max(0, h).toFixed(1) + '" fill="' + se.color + '" style="cursor:pointer"><title>' + esc(cat + ' · ' + se.name + ': ' + v) + '</title></rect>';
        if (!stacked && v && inner > 14) s += '<text x="' + (x + inner / 2) + '" y="' + (y - 2) + '" font-size="10" text-anchor="middle" fill="var(--mut)">' + v + '</text>';
        acc += v;
      });
      const every = Math.ceil(cats.length / Math.max(1, Math.floor(iw / 46)));
      if (i % every === 0) s += '<text x="' + (pl + bw * i + bw / 2) + '" y="' + (H - pb + 15) + '" font-size="11" text-anchor="middle" fill="var(--mut)">' + esc(cat) + '</text>';
    });
    if (opts.line) { const ln = opts.line; const mx = Math.max(1, ...ln.vals.map(Math.abs)); const pts = ln.vals.map((v, i) => (pl + bw * i + bw / 2).toFixed(1) + ',' + (pt + ih / 2 - (ih / 2) * v / mx).toFixed(1)).join(' '); s += '<polyline points="' + pts + '" fill="none" stroke="var(--ink)" stroke-width="2" stroke-dasharray="4 3"/>'; }
    el.innerHTML = '<svg viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="' + esc(opts.label || 'gráfico') + '">' + s + '</svg>';
    el.querySelectorAll('rect[data-i]').forEach(r => r.addEventListener('click', () => opts.onClick && opts.onClick(+r.dataset.i, +r.dataset.j)));
  };
  const ro = new ResizeObserver(draw); ro.observe(el); draw();
}
function legend(series) { return '<div class="legend">' + series.map(s => '<span><i style="background:' + s.color + '"></i>' + esc(s.name) + '</span>').join('') + '</div>'; }
// registros "FEITO: ..." dos comentários, calculados uma vez por leitura
let _rgCache = null;
function registrosTodos() {
  if (_rgCache && _rgCache.m === MODEL && _rgCache.eq === EQUIPE) return _rgCache.v;
  const eq = eqAtual(); const v = [];
  for (const c of MODEL.cards) {
    const r = window.Equipe.registrosDe(eq, c);
    // campos Operador/Ajudante e membros do cartão que são da equipe: entram uma vez por pedido, só se a pessoa não tem FEITO: nele
    const ja = new Set(r.flatMap(x => x.pessoas.map(p => window.Equipe.norm(p.nome))));
    const extra = window.Equipe.pessoasCampos(eq, c).filter(p => !ja.has(window.Equipe.norm(p.nome)));
    const st = (c.producoes || [])[(c.producoes || []).length - 1];
    const t = st ? (st.fim || st.ini) : c.concl;
    if (extra.length && t) r.push({ id: c.id + ':campos', t, por: '', txt: 'Responsáveis do cartão (' + extra.map(p => p.fonte).filter((f, i, a) => a.indexOf(f) === i).join(', ') + ')', qtd: c.qtd || 0, produto: c.qtd ? 'peças (descrição)' : '', pessoas: extra.map(p => ({ nome: p.nome, papel: p.papel })), tec: c.setores.filter(x => x !== 'ND'), tecFonte: 'cartão', cores: null, campo: true });
    c._rgs = r; for (const x of r) v.push(Object.assign(Object.create(c), { _rg: x }));
  }
  _rgCache = { m: MODEL, eq: EQUIPE, v }; return v;
}
const rgPessoas = r => r.pessoas.map(p => p.nome + (p.papel === 'ajudante' ? ' (aj.)' : '')).join(', ');
const ETP_N = { material_chegou: 'Material chegou', fila_producao: 'Aguardando produção', em_producao: 'Em produção', embalar: 'Aguardando embalar' };
const hUt = h => h == null ? '—' : h < 1 ? Math.round(h * 60) + ' min' : (Math.round(h * 10) / 10).toString().replace('.', ',') + ' h' + (h >= 11 ? ' (' + (Math.round(h / 11 * 10) / 10).toString().replace('.', ',') + ' dias úteis)' : '');
function durTxt(ms) { const h = ms / 36e5; if (h < 1) return Math.max(1, Math.round(ms / 6e4)) + ' min'; if (h < 24) return (Math.round(h * 10) / 10).toString().replace('.', ',') + ' h'; return (Math.round(h / 24 * 10) / 10).toString().replace('.', ',') + ' dias'; }
function hbars(rows, onClickKey) {
  const max = Math.max(1, ...rows.map(r => r.parts.reduce((s, p) => s + p.v, 0)));
  return rows.map(r => { const tot = r.parts.reduce((s, p) => s + p.v, 0); return '<div class="hb" data-hb="' + esc(r.key) + '" role="button" tabindex="0"><span class="lab">' + esc(r.label) + '</span><span class="bar">' + r.parts.map(p => '<i style="width:' + (100 * p.v / max).toFixed(1) + '%;background:' + p.color + '" title="' + esc(p.name + ': ' + p.v) + '"></i>').join('') + '</span><b style="text-align:right">' + tot + '</b></div>'; }).join('');
}

/* ---------------- cálculos agregados ---------------- */
function weeklySeries(cards) {
  const m = MODEL; const ws = m.weeks;
  const idx = t => { const w = M.weekStart(t); return ws.indexOf(w); };
  const ent = ws.map(() => 0), con = ws.map(() => 0), fin = ws.map(() => 0), rem = ws.map(() => 0);
  for (const c of cards) {
    if (c.created >= m.wStart) { const i = idx(c.created); if (i >= 0) ent[i]++; }
    if (c.concl && c.concl >= m.wStart) { const i = idx(c.concl); if (i >= 0) con[i]++; }
    if (c.fim && c.fim >= m.wStart) { const i = idx(c.fim); if (i >= 0) fin[i]++; }
    for (const x of c.mudancas) { const i = idx(x.t); if (i >= 0) rem[i]++; }
  }
  // fila em casa (material na empresa, sem iniciar) no fim de cada semana
  const filaN = ws.map(() => 0), filaIdade = ws.map(() => []);
  ws.forEach((w, i) => { const t = Math.min(m.now, M.dayStart(w + 7)); for (const c of cards) for (const [a, b] of c.ivCasa || []) if (a <= t && (b == null || b > t)) { filaN[i]++; filaIdade[i].push((t - a) / DAY); } });
  return { semanas: ws.map(w => fmtD(M.dayStart(w))), ent, con, fin, rem, filaN, filaMed: filaIdade.map(a => a.length ? Math.round(median(a) * 10) / 10 : 0) };
}
function stageStats(cards) {
  const d = {};
  for (const c of cards) for (let i = 0; i < c.moves.length - 1; i++) { const a = c.moves[i], b = c.moves[i + 1]; if (a.to !== b.from) continue; const g = (STAGES[a.to] || {}).g; if (!g || g === 'fora' || g === 'fim') continue; (d[a.to] = d[a.to] || []).push((b.t - a.t) / DAY); }
  return Object.keys(STAGES).filter(s => d[s] && d[s].length).map(s => ({ s, n: d[s].length, med: Math.round(median(d[s]) * 10) / 10, p90: Math.round(pct(d[s], .9) * 10) / 10 }));
}
function personStats(m) {
  const by = {};
  for (const c of m.cards) {
    const k = c.vend || '(sem vendedor)'; const x = by[k] = by[k] || { aberto: 0, vencido: 0, bloq: 0, concl: 0, pecas: 0, remarc: 0 };
    if (c.open && M.OPEN_G.has(c.g)) { x.aberto++; if (c.vencido) x.vencido++; if (c.bloq.length) x.bloq++; x.pecas += c.qtd || 0; }
    if (c.concl && c.concl >= m.wStart) x.concl++;
    if (c.nMud) x.remarc++;
  }
  return by;
}

/* ---------------- abas ---------------- */
const VIEWS = [['', 'Juntos'], ['FG', 'Fortune Geral'], ['EV', 'Produção Evolute']];
function saudacao() { const h = new Date(Date.now() - 3 * 3600e3).getUTCHours(); return h < 12 ? 'Bom dia' : h < 18 ? 'Boa tarde' : 'Boa noite'; }
function renderViews() {
  $('#views').innerHTML = VIEWS.map(([k, n]) => '<button type="button" data-v="' + k + '" aria-pressed="' + (F.quadro === k) + '">' + esc(n) + '</button>').join('');
  $('#views').querySelectorAll('[data-v]').forEach(b => b.onclick = () => { F.quadro = b.dataset.v; LS.set('painel.visao', F.quadro); render(); });
  const qn = F.quadro === 'FG' ? 'Fortune Geral' : F.quadro === 'EV' ? 'Produção Evolute' : 'Fortune, RMB e Evolute';
  const tn = (TABS.find(t => t[0] === TAB) || TABS[0])[1];
  $('#titulo').innerHTML = TAB === 'visao' ? esc(saudacao()) + ', <em>produção</em>' : esc(tn) + ' <em>· ' + esc(qn) + '</em>';
}
function renderNav() {
  const o = MODEL.open.filter(c => !F.quadro || c.bk === F.quadro);
  const pv = previsao(MODEL.cards.filter(c => !F.quadro || c.bk === F.quadro)); const bd = { prontos: [o.filter(c => c.status2 === 'feito_coment').length, ''], previsao: [(pv.alertaHoje || pv.alertaAmanha) ? '!' : 0, 'r'], pedidos: [o.length, ''], alertas: [o.filter(c => c.sev === 'critico').length, 'r'], funil: [o.filter(c => c.vencido).length, 'r'] };
  let h = '', sec = '';
  for (const [k, n, g] of TABS) {
    if (g !== sec) { sec = g; h += '<div class="sec">' + (g === 'op' ? 'Operação' : 'Análise') + '</div>'; }
    const b = bd[k];
    h += '<button role="tab" type="button" data-tab="' + k + '" aria-selected="' + (TAB === k) + '"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + ICO[k] + '</svg>' + esc(n) + (b && b[0] ? '<span class="bd ' + b[1] + '">' + b[0] + '</span>' : '') + '</button>';
  }
  $('#tabs').innerHTML = h;
  $('#tabs').querySelectorAll('button').forEach(b => b.onclick = () => { TAB = b.dataset.tab; try { history.replaceState(null, '', '#' + TAB); } catch (e) { } render(); window.scrollTo(0, 0); });
  const nf = ['emp', 'setor', 'resp', 'etapa', 'prazo', 'mat', 'bloq', 'etiqueta', 'prod', 'de', 'ate'].filter(k => F[k]).length;
  $('#btnFiltros').innerHTML = 'Filtros' + (nf ? '<span class="fcount">' + nf + '</span>' : '');
  if (document.activeElement !== $('#gq')) $('#gq').value = F.q;
}
function render() {
  if (!MODEL) return;
  if (!TABS.some(t => t[0] === TAB)) TAB = TABS[0][0];
  renderViews(); renderNav();
  const fn = { setores: vSetores, meta: vMeta, prontos: vProntos, previsao: vPrevisao, cronograma: vCronograma, gravacoes: vGravacoes, visao: vVisao, funil: vFunil, carteira: vCarteira, pedidos: vPedidos, material: vMaterial, turnos: vTurnos, etapas: vEtapas, ranking: vRanking, prazos: vPrazos, produtividade: vProd, alertas: vAlertas, plano: vPlano, conferencia: vConferencia, qualidade: vQualidade, como: vComo }[TAB] || vVisao;
  const main = $('#main'); const banners = [...main.querySelectorAll('.banner.sys')];
  main.innerHTML = ''; banners.forEach(b => main.appendChild(b));
  const wrap = document.createElement('div'); main.appendChild(wrap);
  fn(wrap);
  wrap.querySelectorAll('th[data-k]').forEach(th => th.onclick = () => { const id = th.closest('table').dataset.t; const cur = sorts[id]; sorts[id] = { k: th.dataset.k, d: cur && cur.k === th.dataset.k ? -cur.d : 1 }; if (id === 'drill') { openList($('#dlgT').textContent.replace(/ \(\d+\)$/, ''), TABLES.drill.rows); } else render(); });
  wrap.querySelectorAll('tr[data-id],.kc[data-id],li[data-id]').forEach(tr => tr.onclick = e => { if (e.target.closest('a')) return; openCard(tr.dataset.id); });
  wrap.querySelectorAll('[data-csv]').forEach(b => b.onclick = () => exportCsv(b.dataset.csv));
  const o = MODEL.open.filter(c => !F.quadro || c.bk === F.quadro); const v = o.filter(c => c.vencido).length;
  $('#manchete').textContent = o.length + ' pedidos com produção não concluída · ' + v + ' vencidos · ' + o.filter(c => c.venceHoje).length + ' vencem hoje · ' + o.filter(c => c.fila === 'A' || c.fila === 'B').length + ' com material na empresa sem produção iniciada';
}
function bindDrill(root, map) {
  root.querySelectorAll('[data-drill]').forEach(el => { const f = () => { const d = map[el.dataset.drill]; if (d) openList(d[0], d[1], d[2]); }; el.onclick = f; el.onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); f(); } }; });
}
function kpi(key, label, val, kind, cls) { return '<button type="button" class="kpi ' + (cls || '') + '" data-drill="' + key + '"><span class="l">' + esc(label) + '</span><span class="v">' + esc(val) + '</span><span class="k">' + esc(kind) + '</span></button>'; }

const PERS = [['hoje', 'Hoje'], ['ontem', 'Ontem'], ['semana', 'Semana'], ['mes', 'Mês']];
if (!PERS.some(p => p[0] === PER)) PER = 'hoje';
function perRange(per) {
  per = per || PER; const now = MODEL.now, d0 = M.dayN(now);
  let prevBD = d0 - 1; while (!M.isBD(prevBD)) prevBD--;
  if (per === 'ontem') return { a: M.dayStart(prevBD), d0: prevBD, d1: prevBD, b: M.dayStart(prevBD + 1) - 1, nome: prevBD === d0 - 1 ? 'ontem' : 'no último dia útil (' + fmtD(M.dayStart(prevBD) + 12 * 3600e3) + ')' };
  if (per === 'semana') { const a = M.weekStart(now); return { a: M.dayStart(a), d0: a, d1: d0, b: now, nome: 'nesta semana' }; }
  if (per === 'mes') { const x = new Date(now - 3 * 3600e3); const a = M.dayN(Date.UTC(x.getUTCFullYear(), x.getUTCMonth(), 1) + 3 * 3600e3 + 3600e3); return { a: M.dayStart(a), d0: a, d1: d0, b: now, nome: 'neste mês' }; }
  return { a: M.dayStart(d0), d0, d1: d0, b: now, nome: 'hoje' };
}
// período anterior equivalente, para comparação
function perPrev() {
  const R = perRange(), now = MODEL.now;
  if (PER === 'hoje') { const r = perRange('ontem'); return Object.assign(r, { b: r.a + (now - R.a), nome: 'ontem até esta hora' }); }
  if (PER === 'ontem') { let d = R.d0 - 1; while (!M.isBD(d)) d--; return { a: M.dayStart(d), b: M.dayStart(d + 1) - 1, nome: 'dia útil anterior' }; }
  if (PER === 'semana') return { a: R.a - 7 * DAY, b: now - 7 * DAY, nome: 'semana passada até este dia' };
  const x = new Date(R.a - 3 * 3600e3 - DAY); const a = Date.UTC(x.getUTCFullYear(), x.getUTCMonth(), 1) + 3 * 3600e3; return { a, b: a + (now - R.a), nome: 'mês passado até este dia' };
}
const delta = (n, p) => { const d = n - p; return d === 0 ? 'igual ao período anterior' : (d > 0 ? '+' : '−') + Math.abs(d) + ' vs período anterior (' + p + ')'; };
const WD = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];
function vVisao(el) {
  const m = MODEL; const o = filt(m.open); const all = filt(m.cards, { noPeriod: true });
  const R = perRange(); const PR = perPrev(); const inR = t => t != null && t >= R.a && t <= R.b;
  const PV = previsao(all);
  const entr = all.filter(c => inR(c.created)), conc = all.filter(c => inR(c.concl)), fins = all.filter(c => inR(c.fim));
  const ot = conc.filter(c => c.dueConcl != null); const okA = ot.filter(c => dayN(c.concl) <= dayN(c.dueConcl));
  const remC = all.filter(c => c.mudancas.some(x => inR(x.t)));
  const venc = o.filter(c => c.vencido), hoje = o.filter(c => c.venceHoje), logo = o.filter(c => c.venceLogo);
  const casaSem = o.filter(c => (c.fila === 'A' || c.fila === 'B' || c.fila === 'D'));
  const bloq = o.filter(c => c.bloq.length), semP = o.filter(c => c.due == null), semR = o.filter(c => !c.vend);
  const exped = filt(m.cards.filter(c => c.open && c.g === 'concl'));
  const acao = o.filter(c => c.sevN >= 3).sort((a, b) => b.urg - a.urg);
  const maisAntigo = venc.length ? Math.max(...venc.map(c => c.diasAtraso || 0)) : 0;
  const D = { aberto: ['Pedidos em aberto (produção não concluída)', o], venc: ['Atrasados e ainda abertos', venc], hoje: ['Vencem hoje', hoje], logo: ['Vencem nos próximos ' + P.horizonDU + ' dias úteis', logo], casa: ['Material na empresa, produção não iniciada', casaSem, ['emp', 'ped', 'cli', 'setor', 'etapa', 'evid', 'cheg', 'lib', 'falta', 'prazo', 'link']], bloq: ['Com bloqueio', bloq], semp: ['Sem prazo', semP], semr: ['Sem vendedor no título', semR],
    conc: ['Produção concluída ' + R.nome, conc, ['emp', 'ped', 'cli', 'setor', 'conc', 'prim', 'atual', 'nmud', 'sit', 'link']], entr: ['Pedidos que entraram ' + R.nome, entr, ['emp', 'ped', 'cli', 'setor', 'entrada', 'etapa', 'prazo', 'vend', 'link']], rem: ['Pedidos com prazo alterado ' + R.nome, remC, ['emp', 'ped', 'cli', 'prim', 'ant', 'atual', 'nmud', 'dadd', 'ultmud', 'motmud', 'link']], exped: ['Prontos aguardando expedição/entrega', exped, ['emp', 'ped', 'cli', 'etapa', 'prazo', 'espera', 'vend', 'link']], fins: ['Finalizados ' + R.nome, fins, ['emp', 'ped', 'cli', 'conc', 'atual', 'sit', 'link']] };
  const hojeTxt = (() => { const x = new Date(m.now - 3 * 3600e3); return ['domingo', 'segunda-feira', 'terça-feira', 'quarta-feira', 'quinta-feira', 'sexta-feira', 'sábado'][x.getUTCDay()] + ', ' + x.getUTCDate() + ' de ' + ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'][x.getUTCMonth()]; })();
  // ranking por vendedor
  const by = {}; for (const c of o) { const k = c.vend || '(sem vendedor)'; const x = by[k] = by[k] || { n: 0, v: 0, cs: [] }; x.n++; if (c.vencido) x.v++; x.cs.push(c); }
  const concBy = {}; for (const c of conc) { const k = c.vend || '(sem vendedor)'; concBy[k] = (concBy[k] || 0) + 1; }
  const rk = Object.entries(by).sort((a, b) => b[1].n - a[1].n); const rmax = Math.max(1, ...rk.map(r => r[1].n));
  // funil por grupo
  const FG_ = [['pre', 'Antes do material'], ['casa', 'Material na empresa'], ['prod', 'Em produção'], ['bloq', 'Pendente'], ['concl', 'Pronto, aguardando entrega']];
  const grpCards = g => g === 'concl' ? exped : o.filter(c => c.g === g);
  el.innerHTML = '<div class="dateline"><span class="note">' + esc(hojeTxt) + ' · <a href="#" data-drill="venc">' + venc.length + ' pedidos atrasados</a>' + esc(periodTxt()) + '</span><div class="seg" id="perSeg" role="group" aria-label="Período">' + PERS.map(([k, n]) => '<button type="button" data-per="' + k + '" aria-pressed="' + (PER === k) + '">' + n + '</button>').join('') + '</div></div>' +
    ((PV.alertaHoje || PV.alertaAmanha) ? '<div class="banner"><b>Alerta de carga:</b> ' + PV.rows[0].carga + ' pedidos vencem hoje (com os atrasados) e ' + PV.rows[1].carga + ' amanhã, para uma capacidade média de ' + PV.cap.med + ' por dia. <a href="#" data-goto="previsao">Ver previsão</a> · <a href="#" data-goto="cronograma">Cronograma</a></div>' : '') +
    (acao.length ? '<div class="banner info">' + acao.filter(c => c.sev === 'critico').length + ' pedidos estão em situação crítica hoje. <a href="#" data-goto="alertas">Abrir alertas</a></div>' : '') +
    '<div class="kpis">' + kpi('aberto', 'Pedidos em aberto', o.length, (o.filter(c => c.g === 'prod').length) + ' em produção agora', '') + kpi('venc', 'Atrasados', venc.length, venc.length ? 'mais antigo há ' + maisAntigo + ' dias úteis' : 'nenhum vencido', 'red') + kpi('hoje', 'Vencem hoje', hoje.length, logo.length + ' nos próximos ' + P.horizonDU + ' dias úteis', 'amb') + kpi('casa', 'Material na casa, sem iniciar', casaSem.length, 'filas A, B e D', 'teal') +
    kpi('entr', 'Entraram ' + R.nome, entr.length, delta(entr.length, all.filter(c => c.created >= PR.a && c.created <= PR.b).length), '') + kpi('conc', 'Ficaram prontos ' + R.nome, conc.length, delta(conc.length, all.filter(c => c.concl && c.concl >= PR.a && c.concl <= PR.b).length) + (ot.length ? ' · ' + Math.round(100 * okA.length / ot.length) + '% no prazo' : ''), 'teal') + kpi('rem', 'Prazos remarcados', remC.length, 'pedidos com prazo alterado ' + R.nome, remC.length ? 'amb' : '') + kpi('exped', 'Prontos para entregar', exped.length, 'aguardando expedição ou retirada', '') + '</div>' +
    '<div class="grid21"><div class="panel"><h3>Entradas e conclusões por dia</h3><p class="note">' + esc(R.nome.charAt(0).toUpperCase() + R.nome.slice(1)) + ' · ' + entr.length + ' entraram, ' + conc.length + ' concluídos</p>' + legend([{ name: 'Entraram', color: PAL[0] }, { name: 'Produção concluída', color: PAL[1] }]) + '<div class="fig" id="figES"></div></div>' +
    '<div class="panel"><h3>Ranking da equipe</h3><p class="note">Pedidos em aberto por vendedor · concluídos ' + esc(R.nome) + '</p><ol class="rank">' + rk.slice(0, 8).map(([k, x], i) => '<li data-rk="' + esc(k) + '" tabindex="0"><span class="pos">' + (i + 1) + '</span>' + avHtml(k) + '<span><b>' + esc(k) + '</b><small>' + x.n + ' em aberto · ' + (concBy[k] || 0) + ' concluídos</small></span><span class="tag" style="color:' + (x.v ? 'var(--cla)' : 'var(--mut)') + '">' + (x.v ? x.v + ' atrasados' : '—') + '</span><span></span><span></span><span class="bar"><i style="width:' + (100 * (x.n - x.v) / rmax).toFixed(1) + '%;background:var(--acc)"></i><i style="width:' + (100 * x.v / rmax).toFixed(1) + '%;background:var(--cla)"></i></span></li>').join('') + '</ol>' + (rk.length > 8 ? '<p class="note"><a href="#" data-goto="carteira">Ver todos os ' + rk.length + ' vendedores</a></p>' : '') + '</div></div>' +
    '<div class="panel" style="margin-top:16px"><h3>Funil de produção</h3><p class="note">Pedidos abertos agora e finalizados ' + esc(R.nome) + ' · <a href="#" data-goto="funil">abrir funil</a></p><div class="funil">' + FG_.map(([g, n]) => { const cs = grpCards(g); const vv = cs.filter(c => c.vencido).length; return '<button type="button" data-grp="' + g + '" class="' + (cs.length ? '' : 'z') + '"><span class="pl">' + esc(n) + '</span><span class="pv">' + cs.length + '</span><span class="px' + (vv ? ' r' : '') + '">' + (vv ? vv + ' atrasados' : '—') + '</span></button>'; }).join('') + '<button type="button" data-drill="fins" class="' + (fins.length ? '' : 'z') + '"><span class="pl">Finalizados</span><span class="pv">' + fins.length + '</span><span class="px">' + esc(R.nome) + '</span></button></div></div>' +
    '<h2>Pedidos que precisam de ação hoje</h2><p class="note">Gravidade crítica ou alta, vencidos primeiro. O "responsável registrado" é o vendedor no título do cartão.</p>' +
    '<div class="toolbar">' + csvBtn('acao') + '</div>' +
    table('acao', acao, ['sev', 'pedido', 'etapa', 'prazo', 'motivo1', 'acao'], { sort: null, title: 'Ação hoje', csv: true, limit: 25 });
  el.querySelectorAll('[data-per]').forEach(b => b.onclick = () => { PER = b.dataset.per; LS.set('painel.per', PER); render(); });
  el.querySelectorAll('[data-goto]').forEach(a => a.onclick = e => { e.preventDefault(); TAB = a.dataset.goto; render(); window.scrollTo(0, 0); });
  el.querySelectorAll('[data-grp]').forEach(b => b.onclick = () => { const g = b.dataset.grp; openList(FG_.find(x => x[0] === g)[1], grpCards(g)); });
  el.querySelectorAll('[data-rk]').forEach(li => { const f = () => openList('Carteira de ' + li.dataset.rk, by[li.dataset.rk].cs); li.onclick = f; li.onkeydown = e => { if (e.key === 'Enter') f(); }; });
  // gráfico diário
  const days = []; for (let d = Math.max(R.d0, R.d1 - 30); d <= R.d1; d++) days.push(d);
  if (days.length < 7) { const d1 = R.d1; days.length = 0; for (let d = d1 - 6; d <= d1; d++) days.push(d); }
  const cnt = (arr, f) => days.map(d => arr.filter(c => { const t = f(c); return t != null && dayN(t) === d; }).length);
  const ent2 = cnt(all, c => c.created), con2 = cnt(all, c => c.concl);
  const lab = days.map(d => { const t = M.dayStart(d); return days.length <= 7 ? WD[new Date(t - 3 * 3600e3).getUTCDay()] : fmtD(t); });
  barSvg($('#figES'), lab, [{ name: 'Entraram', vals: ent2, color: PAL[0] }, { name: 'Produção concluída', vals: con2, color: PAL[1] }], { label: 'Entradas e conclusões por dia', onClick: (i, j) => { const d = days[i]; const cs = all.filter(c => { const t = j === 0 ? c.created : c.concl; return t != null && dayN(t) === d; }); openList((j === 0 ? 'Entraram' : 'Produção concluída') + ' em ' + fmtD(M.dayStart(d)), cs, ['emp', 'ped', 'cli', 'setor', 'entrada', 'conc', 'sit', 'prazo', 'link']); } });
  bindDrill(el, D);
}

/* ---------------- capacidade, previsão e cronograma ---------------- */
function capacidade(cards) {
  const m = MODEL; const d1 = dayN(m.now); const dias = []; for (let d = d1 - 1; dias.length < 10; d--) if (M.isBD(d)) dias.push(d);
  const set = new Set(dias); const per = {}; dias.forEach(d => per[d] = { conc: 0, ent: 0 });
  for (const c of cards) { if (c.concl && set.has(dayN(c.concl))) per[dayN(c.concl)].conc++; if (c.created && set.has(dayN(c.created))) per[dayN(c.created)].ent++; }
  const conc = dias.map(d => per[d].conc), ent = dias.map(d => per[d].ent);
  return { dias, conc, ent, med: Math.max(1, Math.round(median(conc))), media: Math.round(conc.reduce((a, b) => a + b, 0) / dias.length * 10) / 10, entMed: Math.round(ent.reduce((a, b) => a + b, 0) / dias.length * 10) / 10 };
}
function proxDias(n) { const out = []; let d = dayN(MODEL.now); if (!M.isBD(d)) d = M.addBD(d, 1); out.push(d); while (out.length < n) { d = M.addBD(d, 1); out.push(d); } return out; }
const diaNome = d => { const t = M.dayStart(d); const x = new Date(t - 3 * 3600e3 + 12 * 3600e3); return WD[x.getUTCDay()] + ' ' + fmtD(t + 12 * 3600e3); };
function previsao(cardsAll) {
  const m = MODEL; const o = cardsAll.filter(c => c.open && M.OPEN_G.has(c.g)); const cap = capacidade(cardsAll);
  const dias = proxDias(10); const hoje = dias[0];
  const rows = dias.map((d, i) => {
    const vence = o.filter(c => c.dueDay != null && (i === 0 ? c.dueDay <= d : c.dueDay === d));
    const casa = vence.filter(c => c.g !== 'pre'); const sem = vence.filter(c => c.g === 'pre');
    const chega = o.filter(c => c.g === 'pre' && c.prevCheg && (i === 0 ? c.prevCheg.day <= d : c.prevCheg.day === d));
    return { d, vence, casa, sem, chega, carga: vence.length, excesso: vence.length - cap.med };
  });
  const amanha = rows[1];
  return { cap, rows, amanha, alertaAmanha: amanha && amanha.carga > cap.med * 1.2, alertaHoje: rows[0].carga > cap.med * 1.2, semPrev: o.filter(c => c.g === 'pre' && !c.prevCheg).length };
}
function cronograma(cardsAll, nDias) {
  const P_ = previsao(cardsAll); const K = P_.cap.med; const dias = proxDias(nDias || 5);
  const o = cardsAll.filter(c => c.open && M.OPEN_G.has(c.g));
  const key = c => [c.vencido ? 0 : 1, c.due || 9e15, c.chegada || 0];
  const cmp = (a, b) => { const x = key(a), y = key(b); for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] - y[i]; return 0; };
  const pool = o.filter(c => c.g === 'casa' && (c.fila === 'A' || c.fila === 'B'));
  const futuros = o.filter(c => c.g === 'pre' && c.prevCheg);
  const used = new Set(); const plan = [];
  dias.forEach((d, i) => {
    const disp = pool.concat(futuros.filter(c => M.addBD(c.prevCheg.day, 0) < d || (c.prevCheg.day < d))).filter(c => !used.has(c.id)).sort(cmp);
    const take = disp.slice(0, K); take.forEach(c => used.add(c.id));
    plan.push({ d, itens: take.map(c => ({ c, atrasa: c.dueDay != null && c.dueDay < d, futuro: c.g === 'pre' })), emProd: i === 0 ? o.filter(c => c.g === 'prod') : [] });
  });
  const sobra = pool.concat(futuros).filter(c => !used.has(c.id)).sort(cmp);
  return { K, dias, plan, sobra, cap: P_.cap };
}
function vbars(rows, cap) {
  const max = Math.max(cap * 1.3, ...rows.map(r => r.carga), 1);
  return '<div class="vb" role="img" aria-label="Carga prevista por dia">' + rows.map((r, i) => '<button type="button" class="vb-c" data-vb="' + i + '"><span class="vb-n' + (r.carga > cap * 1.2 ? ' r' : '') + '">' + r.carga + '</span><span class="vb-bar"><i style="height:' + (100 * r.sem.length / max).toFixed(1) + '%;background:#d9cfc6" title="ainda sem material: ' + r.sem.length + '"></i><i style="height:' + (100 * r.casa.length / max).toFixed(1) + '%;background:var(--acc)" title="material na casa: ' + r.casa.length + '"></i><em style="bottom:' + (100 * cap / max).toFixed(1) + '%" title="capacidade média: ' + cap + '/dia"></em></span><span class="vb-l">' + esc(i === 0 ? 'hoje' : i === 1 ? 'amanhã' : diaNome(r.d)) + '</span></button>').join('') + '</div>';
}
function vPrevisao(el) {
  const m = MODEL; const all = filt(m.cards, { noPeriod: true }); const P_ = previsao(all); const cap = P_.cap;
  const r0 = P_.rows[0], r1 = P_.rows[1];
  const semana = P_.rows.slice(0, 5).reduce((s, r) => s + r.carga, 0);
  const alerta = P_.alertaAmanha || P_.alertaHoje;
  const D = {}; P_.rows.forEach((r, i) => { D['v' + i] = ['Vencem ' + (i === 0 ? 'hoje (inclui atrasados)' : diaNome(r.d)), r.vence, ['sev', 'pedido', 'etapa', 'mat', 'prazo']]; D['c' + i] = ['Material previsto para ' + diaNome(r.d), r.chega, ['pedido', 'etapa', 'prevcheg', 'prazo']]; });
  D.semprev = ['Aguardando material sem previsão de chegada escrita', all.filter(c => c.open && c.g === 'pre' && !c.prevCheg), ['sev', 'pedido', 'etapa', 'prazo']];
  el.innerHTML = (alerta ? '<div class="banner"><b>Alerta de carga:</b> ' + (P_.alertaHoje ? r0.carga + ' pedidos vencem hoje ou já estão atrasados' : '') + (P_.alertaHoje && P_.alertaAmanha ? ' e ' : '') + (P_.alertaAmanha ? r1.carga + ' vencem amanhã' : '') + ', contra uma capacidade média de ' + cap.med + ' pedidos concluídos por dia. Vale antecipar hoje o que já tem material na casa.</div>' : '<div class="banner info">Carga dentro da capacidade para hoje e amanhã.</div>') +
    '<div class="kpis">' + kpi('v0', 'Vencem hoje + atrasados', r0.carga, r0.casa.length + ' com material na casa', P_.alertaHoje ? 'red' : '') + kpi('v1', 'Vencem amanhã', r1.carga, r1.casa.length + ' com material, ' + r1.sem.length + ' sem', P_.alertaAmanha ? 'red' : 'amb') +
    '<button type="button" class="kpi teal"><span class="l">Capacidade média</span><span class="v">' + cap.med + '/dia</span><span class="k">mediana de concluídos nos últimos 10 dias úteis (média ' + String(cap.media).replace('.', ',') + ')</span></button>' +
    '<button type="button" class="kpi"><span class="l">Entradas por dia</span><span class="v">' + String(cap.entMed).replace('.', ',') + '</span><span class="k">pedidos novos, média dos últimos 10 dias úteis</span></button>' +
    '<button type="button" class="kpi' + (semana > cap.med * 5 ? ' red' : '') + '"><span class="l">Carga dos próximos 5 dias</span><span class="v">' + semana + '</span><span class="k">capacidade no período ≈ ' + cap.med * 5 + '</span></button>' +
    kpi('semprev', 'Sem previsão de chegada', P_.semPrev, 'aguardando material sem data escrita no cartão', P_.semPrev ? 'amb' : '') + '</div>' +
    '<div class="grid21"><div class="panel"><h3>Carga prevista por dia</h3><p class="note">Pedidos que vencem em cada dia útil (hoje inclui os atrasados). Laranja = material na casa; bege = ainda sem material. A linha tracejada é a capacidade média (' + cap.med + ' por dia).</p><div class="fig" style="min-height:260px">' + vbars(P_.rows, cap.med) + '</div></div>' +
    '<div class="panel"><h3>Material previsto para chegar</h3><p class="note">Datas escritas nos comentários ou na descrição ("previsão de chegada dia ...").</p><ol class="rank">' + P_.rows.filter(r => r.chega.length).slice(0, 8).map((r, i) => '<li data-drill="c' + P_.rows.indexOf(r) + '"><span class="pos">' + r.chega.length + '</span><span></span><span><b>' + esc(P_.rows.indexOf(r) === 0 ? 'Hoje ou antes' : diaNome(r.d)) + '</b><small>' + esc(r.chega.slice(0, 3).map(c => pedidoTxt(c) + ' ' + c.cliente).join(' · ')) + (r.chega.length > 3 ? ' …' : '') + '</small></span><span></span></li>').join('') + '</ol>' + (P_.rows.some(r => r.chega.length) ? '' : '<p class="note">Nenhuma previsão escrita nos cartões abertos.</p>') + '</div></div>' +
    '<p class="note" style="margin-top:12px">Como o alerta funciona: liga quando os pedidos que vencem num dia passam 20% da capacidade média. A capacidade vem do que realmente foi concluído (cartões que entraram em "pronto") nos últimos 10 dias úteis. Entradas: ' + cap.ent.join(', ') + ' · concluídos: ' + cap.conc.join(', ') + ' (do dia útil mais recente para o mais antigo).</p>';
  el.querySelectorAll('[data-vb]').forEach(b => b.onclick = () => { const d = D['v' + b.dataset.vb]; openList(d[0], d[1], d[2]); });
  bindDrill(el, D);
}
function vCronograma(el) {
  const m = MODEL; const all = filt(m.cards, { noPeriod: true }); const C = cronograma(all, 5);
  const rows = []; C.plan.forEach(p => p.itens.forEach((x, i) => rows.push(Object.assign({}, x.c, { _dia: diaNome(p.d), _ord: i + 1, _risco: x.atrasa ? 'vai passar do prazo' : '', _fut: x.futuro }))));
  TABLES.crono = { rows, colKeys: ['crdia', 'crord', 'emp', 'ped', 'cli', 'vend', 'setor', 'etapa', 'prazo', 'origem', 'chegou', 'crrisco', 'link'], csvCols: ['crdia', 'crord', 'emp', 'ped', 'cli', 'vend', 'setor', 'etapa', 'prazo', 'origem', 'chegou', 'crrisco', 'link'], title: 'Cronograma' };
  el.innerHTML = '<div class="dateline"><span class="note">Sugestão de sequência para os próximos 5 dias úteis, com ' + C.K + ' pedidos por dia (a capacidade média real). Ordem: atrasados primeiro, depois o prazo mais próximo. Entram os pedidos com material na casa (filas A e B) e os que têm previsão de chegada escrita no cartão, a partir do dia seguinte à chegada. É uma sugestão para a reunião; nada é mudado no Trello.</span><span class="toolbar" style="margin:0">' + csvBtn('crono', 'Exportar cronograma (CSV)') + (pode('relatorio') ? '<button type="button" id="btnRel2" class="pri">Gerar relatório</button>' : '') + '</span></div>' +
    '<div class="crono">' + C.plan.map((p, i) => '<section class="panel cr-d"><h3>' + esc(i === 0 ? 'Hoje · ' + diaNome(p.d) : diaNome(p.d)) + '</h3><p class="note">' + p.itens.length + ' de ' + C.K + (p.emProd.length ? ' · mais ' + p.emProd.length + ' já em produção' : '') + '</p><ol class="cr-l">' + p.itens.map(x => '<li data-id="' + esc(x.c.id) + '" class="' + (x.atrasa ? 'risk' : '') + '"><b>' + esc(pedidoTxt(x.c)) + '</b> ' + esc(x.c.cliente) + '<span class="cr-m">' + x.c.setores.filter(s => s !== 'ND').slice(0, 2).map(s => '<span class="pill">' + esc(SECTOR_N[s]) + '</span>').join('') + (x.futuro ? '<span class="pill og-transp">chega ' + esc(fmtD(M.dayStart(x.c.prevCheg.day) + 12 * 3600e3)) + '</span>' : '') + '<span class="due' + (x.c.vencido ? ' v' : x.atrasa ? ' h' : '') + '">' + (x.c.due ? esc(fmtD(x.c.due)) : 'sem prazo') + '</span></span></li>').join('') + '</ol></section>').join('') + '</div>' +
    (C.sobra.length ? '<h2>Não cabem nos 5 dias (' + C.sobra.length + ')</h2><p class="note">Com a capacidade atual, estes ficam para depois. Se algum tiver prazo nesta semana, é caso de hora extra, terceirizar ou renegociar.</p>' + table('sobra', C.sobra, ['sev', 'pedido', 'etapa', 'prazo'], { sort: null, csv: true }) : '');
  el.querySelectorAll('.cr-l li[data-id]').forEach(li => li.onclick = () => openCard(li.dataset.id));
  if ($('#btnRel2')) $('#btnRel2').onclick = () => gerarRelatorio();
}

/* ---------------- meta do dia e estratégia ---------------- */
let METAS = null, metasLoading = false;
async function loadMetas() { if (metasLoading || METAS) return; metasLoading = true; try { const d = db ? await db.doc('metas/config').get() : null; METAS = (d && d.exists && d.data()) || {}; } catch (e) { METAS = {}; } metasLoading = false; if (TAB === 'meta') render(); }
const souAdmin = () => !window.USUARIO || window.USUARIO.papel === 'admin';
const pode = a => PERM.pode(a);
function fimDaSemana(d) { let x = d; while (M.wd ? M.wd(x) !== 5 : new Date(M.dayStart(x) - 3 * 3600e3 + 12 * 3600e3).getUTCDay() !== 5) x++; return x; }
function metaDoDia(all) {
  const m = MODEL; const hoje = dayN(m.now); const cap = capacidade(all);
  const o = all.filter(c => c.open && M.OPEN_G.has(c.g));
  const produzir = o.filter(c => c.status2 === 'produzir');
  const soMover = o.filter(c => c.status2 === 'feito_coment');
  const urg = produzir.filter(c => c.vencido || c.venceHoje);
  const prontos = all.filter(c => c.status2 === 'pronto');
  const liberados = prontos.filter(c => !c.pay.block && c.stage !== 'embalar' && c.stage !== 'pronto_cliente');
  const sugProd = Math.max(cap.med, Math.min(urg.length, Math.ceil(cap.med * 1.3)));
  const sugSaida = liberados.length;
  const mt = METAS || {}; const manual = mt.dia === hoje;
  const metaProd = manual && mt.producao > 0 ? mt.producao : sugProd;
  const metaSaida = manual && mt.saida >= 0 && mt.saida !== '' && mt.saida != null ? mt.saida : sugSaida;
  const prontosHoje = all.filter(c => c.concl && dayN(c.concl) === hoje);
  const saidasHoje = all.filter(c => c.saida && c.saida.t && dayN(c.saida.t) === hoje);
  const key = c => [c.vencido ? 0 : 1, c.due || 9e15, c.chegada || 0];
  const cmp = (a, b) => { const x = key(a), y = key(b); for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] - y[i]; return 0; };
  const emProd = produzir.filter(c => c.g === 'prod').sort(cmp);
  const filaA = produzir.filter(c => c.fila === 'A').sort(cmp);
  const filaB = produzir.filter(c => c.fila === 'B').sort(cmp);
  const falta = Math.max(0, metaProd - prontosHoje.length);
  const lista = emProd.concat(filaA).slice(0, falta);
  // semana: o que vence até sexta contra a capacidade dos dias úteis que restam
  const sexta = fimDaSemana(hoje); let du = 0; for (let d = hoje; d <= sexta; d++) if (M.isBD(d)) du++;
  const semana = produzir.filter(c => c.vencido || (c.dueDay != null && c.dueDay <= sexta));
  const vencidos = produzir.filter(c => c.vencido);
  return { cap, hoje, produzir, soMover, urg, prontos, liberados, sugProd, sugSaida, metaProd, metaSaida, manual, prontosHoje, saidasHoje, emProd, filaA, filaB, lista, falta, du, semana, vencidos, porDiaZerar: cap.med + Math.ceil(vencidos.length / 5), pagPend: prontos.filter(c => c.pay.block) };
}
function barra(v, meta) { const p = meta ? Math.min(100, Math.round(100 * v / meta)) : 0; return '<span class="prog" style="height:8px;margin:8px 0 2px;order:2"><i style="width:' + p + '%;background:' + (p >= 100 ? 'var(--ok)' : 'var(--acc)') + '"></i></span>'; }
function vMeta(el) {
  if (!METAS) loadMetas();
  const all = filt(MODEL.cards, { noPeriod: true }); const X = metaDoDia(all);
  const passos = [];
  if (X.soMover.length) passos.push(['Atualizar o Trello', 'Mover para a lista de pronto os <b>' + X.soMover.length + '</b> pedidos que, pelos comentários, já foram feitos. Assim o painel mostra o que falta de verdade.', 'soMover']);
  if (X.emProd.length) passos.push(['Terminar o que já está em produção', '<b>' + X.emProd.length + '</b> pedidos em produção' + (X.emProd.filter(c => c.vencido).length ? ', ' + X.emProd.filter(c => c.vencido).length + ' atrasados' : '') + '. Eles vêm primeiro na lista do dia.', 'emProd']);
  passos.push(['Distribuir por setor', 'Passar a cada responsável a lista do setor na aba <a href="#setores">Setores e equipe</a> (laser para o Ruan, DTF têxtil para o Kaique e assim por diante) e pedir que registrem no cartão quem está fazendo.', 'setores']);
  if (X.filaA.length) passos.push(['Puxar da fila pronta (fila A)', '<b>' + X.filaA.length + '</b> pedidos com material na casa e nada registrado impedindo. Atrasados e prazo mais curto primeiro.', 'filaA']);
  if (X.filaB.length) passos.push(['Destravar a fila B', '<b>' + X.filaB.length + '</b> pedidos com material na casa mas com arte, pagamento ou bloqueio pendente. Cobrar os vendedores de manhã para liberar à tarde.', 'filaB']);
  if (X.pagPend.length) passos.push(['Cobrar pagamento dos prontos', '<b>' + X.pagPend.length + '</b> pedidos prontos esperando pagamento para sair.', 'pagPend']);
  if (X.liberados.length) passos.push(['Fazer sair o que está pronto', '<b>' + X.liberados.length + '</b> pedidos prontos e liberados aguardando entrega, retirada ou envio.', 'liberados']);
  const semCap = X.du * X.cap.med;
  const semanaTxt = X.semana.length > semCap ? 'Até sexta vencem (ou já venceram) <b>' + X.semana.length + '</b> pedidos e a capacidade dos ' + X.du + ' dias úteis que restam é de ~' + semCap + '. Faltam ' + (X.semana.length - semCap) + ': é caso de hora extra, terceirizar ou renegociar prazo.' : 'Até sexta vencem (ou já venceram) <b>' + X.semana.length + '</b> pedidos, dentro da capacidade dos ' + X.du + ' dias úteis que restam (~' + semCap + ').';
  const editar = pode('meta') ? '<details class="panel" style="margin-top:14px"><summary><b>Ajustar as metas de hoje</b></summary><div class="params" style="margin-top:10px"><label>Meta de pedidos prontos<input type="number" min="1" id="mtProd" value="' + X.metaProd + '"></label><label>Meta de saídas<input type="number" min="0" id="mtSaida" value="' + X.metaSaida + '"></label><button type="button" class="pri" id="mtSalvar">Salvar para hoje</button>' + (X.manual ? '<button type="button" id="mtVoltar">Voltar ao sugerido</button>' : '') + '<span class="note" id="mtMsg"></span></div><p class="note">A meta ajustada vale só para hoje e aparece para toda a equipe. Amanhã volta a sugestão automática.</p></details>' : '';
  el.innerHTML = '<div class="dateline"><span class="note">' + esc(diaNome(X.hoje)) + ' · meta ' + (X.manual ? 'ajustada pela gestão' : 'sugerida pela capacidade e pelos prazos') + '</span>' + (pode('relatorio') ? '<button type="button" class="pri" id="btnRelDia">Gerar relatório do dia</button>' : '') + '</div>' +
    '<div class="kpis">' +
    '<button type="button" class="kpi teal" data-drill="prontosHoje"><span class="l">Meta de pedidos prontos hoje</span><span class="v">' + X.prontosHoje.length + ' / ' + X.metaProd + '</span>' + barra(X.prontosHoje.length, X.metaProd) + '<span class="k">' + (X.prontosHoje.length >= X.metaProd ? 'meta batida' : 'faltam ' + (X.metaProd - X.prontosHoje.length)) + '</span></button>' +
    '<button type="button" class="kpi" data-drill="saidasHoje"><span class="l">Meta de saídas hoje</span><span class="v">' + X.saidasHoje.length + ' / ' + X.metaSaida + '</span>' + barra(X.saidasHoje.length, X.metaSaida) + '<span class="k">entregues, retirados ou enviados</span></button>' +
    kpi('urg', 'Urgentes para produzir', X.urg.length, 'atrasados ou vencem hoje', X.urg.length ? 'red' : '') +
    kpi('produzir', 'A produzir de verdade', X.produzir.length, 'sem contar os que o comentário diz prontos') +
    kpi('cap', 'Capacidade real', X.cap.med + '/dia', 'mediana dos últimos 10 dias úteis') +
    '</div>' +
    '<div class="grid21"><div class="panel"><h3>Estratégia do dia</h3><p class="note">Ordem sugerida para a reunião da manhã.</p><ol class="estr">' + passos.map(p => '<li data-drill="' + p[2] + '"><b>' + esc(p[0]) + '.</b> ' + p[1] + '</li>').join('') + '</ol>' +
    '<h3 style="margin-top:16px">Semana</h3><p>' + semanaTxt + '</p>' + (X.vencidos.length ? '<p>Para zerar os <b>' + X.vencidos.length + '</b> atrasados em 5 dias úteis sem criar novos, a produção precisa entregar <b>' + X.porDiaZerar + ' pedidos por dia</b> (hoje faz ~' + X.cap.med + ').</p>' : '') + '</div>' +
    '<div class="panel"><h3>Como a meta é calculada</h3><p class="note">Meta de prontos = a capacidade real (' + X.cap.med + ' por dia) ou o necessário para cobrir os urgentes (' + X.urg.length + '), limitado a 30% acima da capacidade (' + Math.ceil(X.cap.med * 1.3) + '). Sugestão de hoje: <b>' + X.sugProd + '</b>.</p><p class="note">Meta de saídas = pedidos prontos, pagos ou sem pagamento pendente, aguardando entrega, retirada ou envio. Sugestão de hoje: <b>' + X.sugSaida + '</b>.</p><p class="note">Pedido pronto conta quando o cartão entra numa lista de pronto. Saída conta quando vai para Finalizados ou quando um comentário diz entregue, retirado ou enviado.</p></div></div>' + editar +
    '<h2>Para concluir hoje (' + X.lista.length + ')</h2><p class="note">' + (X.falta ? 'Faltam ' + X.falta + ' para a meta. Primeiro o que já está em produção, depois a fila A, atrasados e prazo mais curto primeiro.' : 'Meta de hoje já batida.') + '</p>' +
    table('metaLista', X.lista, ['sev', 'pedido', 'etapa', 'setor', 'pessoas', 'prazo', 'link'], { sort: null, csv: true, title: 'Para concluir hoje' }) +
    (X.soMover.length ? '<h2>Só falta mover no Trello (' + X.soMover.length + ')</h2><p class="note">O comentário mais recente diz que está pronto ou saiu, mas o cartão continua numa lista de produção. Confira e mova.</p>' + table('soMover', X.soMover, ['pedido', 'etapa', 'coment', 'link'], { csv: true, title: 'Só falta mover' }) : '');
  if ($('#btnRelDia')) $('#btnRelDia').onclick = () => gerarRelatorio('hoje');
  bindDrill(el, { prontosHoje: ['Ficaram prontos hoje', X.prontosHoje], saidasHoje: ['Saíram hoje', X.saidasHoje, ['pedido', 'saida', 'saidaem', 'pago', 'link']], urg: ['Urgentes para produzir', X.urg], produzir: ['A produzir de verdade', X.produzir], cap: ['Prontos nos últimos 10 dias úteis', all.filter(c => c.concl && X.cap.dias.includes(dayN(c.concl)))], soMover: ['Só falta mover no Trello', X.soMover, ['pedido', 'etapa', 'coment', 'link']], emProd: ['Em produção', X.emProd], filaA: ['Fila A: material na casa, nada impedindo', X.filaA], filaB: ['Fila B: material na casa, com pendência', X.filaB, ['pedido', 'falta', 'prazo', 'link']], pagPend: ['Prontos com pagamento pendente', X.pagPend, ['pedido', 'aguarda', 'pago', 'prazo', 'link']], liberados: ['Prontos liberados para sair', X.liberados, ['pedido', 'aguarda', 'pago', 'pronto', 'link']] });
  const sv = $('#mtSalvar'); if (sv) sv.onclick = async () => { const v = { dia: X.hoje, producao: Math.max(1, parseInt($('#mtProd').value, 10) || X.sugProd), saida: Math.max(0, parseInt($('#mtSaida').value, 10) || 0), por: (window.USUARIO && window.USUARIO.nome) || '', em: Date.now() }; try { await db.doc('metas/config').set(v); METAS = v; render(); } catch (e) { $('#mtMsg').textContent = 'Não foi possível salvar.'; } };
  const vt = $('#mtVoltar'); if (vt) vt.onclick = async () => { try { await db.doc('metas/config').set({}); METAS = {}; render(); } catch (e) { } };
}

/* ---------------- prontos x concluídos ---------------- */
function vProntos(el) {
  const R = perRange(); const all = filt(MODEL.cards, { noPeriod: true });
  const inR = t => t != null && t >= R.a && t <= R.b;
  const produzir = all.filter(c => c.status2 === 'produzir'); const soMover = all.filter(c => c.status2 === 'feito_coment');
  const embalar = all.filter(c => c.status2 === 'embalar');
  const prontos = all.filter(c => c.status2 === 'pronto'); const conc = all.filter(c => c.status2 === 'concluido' && inR(c.saida.t));
  const prontosR = all.filter(c => inR(c.concl)); const embR = all.filter(c => inR(c.embalado));
  // embalagem: etapa própria, fora dos operadores
  const embSt = []; for (const c of all) for (const e of M.etapasOf(c, ['embalar'])) if (e.fim && inR(e.fim)) embSt.push(Object.assign(Object.create(c), { _et: e }));
  const embH = embSt.map(x => M.horasUteis(x._et.ini, x._et.fim)); const embFila = embalar.map(c => c.stageSince ? M.horasUteis(c.stageSince, MODEL.now) : null).filter(x => x != null);
  const quemEmb = {}; embR.forEach(c => { const k = c.embaladoPor || 'não registrado'; quemEmb[k] = (quemEmb[k] || 0) + 1; });
  const porAg = {}; prontos.forEach(c => { porAg[c.aguarda] = (porAg[c.aguarda] || 0) + 1; });
  const porTipo = {}; conc.forEach(c => { const k = M.SAIDA_N[c.saida.tipo] || c.saida.tipo; porTipo[k] = (porTipo[k] || 0) + 1; });
  const hb = (obj, pre) => { const rows = Object.entries(obj).sort((a, b) => b[1] - a[1]); const mx = Math.max(1, ...rows.map(r => r[1])); return rows.map(([k, v]) => '<div class="hb" data-drill="' + pre + esc(k) + '"><span class="lab">' + esc(k) + '</span><span class="bar"><i style="width:' + (100 * v / mx) + '%;background:var(--acc)"></i></span><b>' + v + '</b></div>').join('') || '<p class="note">Nenhum.</p>'; };
  el.innerHTML = '<div class="dateline"><span class="note">Separa o que a produção ainda precisa fazer, o que ficou pronto e espera sair, e o que já foi concluído (entregue, retirado, enviado ou finalizado), usando as listas do Trello e os comentários dos cartões. Período: ' + esc(R.nome) + '.</span></div>' +
    '<div class="kpis">' + kpi('produzir', 'A produzir de verdade', produzir.length, produzir.filter(c => c.vencido).length + ' atrasados', produzir.filter(c => c.vencido).length ? 'red' : '') +
    kpi('soMover', 'Comentário diz pronto', soMover.length, 'cartão ainda em lista de produção', soMover.length ? 'amb' : '') +
    kpi('prontosR', 'Prontos produção ' + R.nome, prontosR.length, 'entraram em Aguardando embalar ou depois', 'teal') +
    kpi('embalar', 'Aguardando embalar', embalar.length, 'produção pronta, falta embalar', embalar.length ? 'amb' : '') +
    kpi('embR', 'Embalados ' + R.nome, embR.length, 'pronto total: entraram em Pedidos prontos', 'teal') +
    kpi('prontos', 'Prontos aguardando saída', prontos.length, prontos.filter(c => c.pay.block).length + ' com pagamento pendente') +
    kpi('conc', 'Concluídos ' + R.nome, conc.length, 'entregues, retirados, enviados ou finalizados') + '</div>' +
    '<div class="grid2"><div class="panel"><h3>Prontos: aguardando o quê</h3><p class="note">Pedidos com a produção terminada que ainda não saíram.</p>' + hb(porAg, 'ag:') + '</div>' +
    '<div class="panel"><h3>Concluídos ' + esc(R.nome) + ': como saíram</h3><p class="note">Pela lista Finalizados ou pelo comentário (entregue, retirado, enviado).</p>' + hb(porTipo, 'tp:') + '</div></div>' +
    '<h2>Embalagem</h2><p class="note">Etapa própria, separada dos operadores: do cartão entrar em "Pedido pronto - aguardando embalar" até ir para "Pedidos prontos".</p><div class="kpis">' +
    kpi('embalar', 'Fila de embalar agora', embalar.length, embFila.length ? 'esperando há ' + hUt(median(embFila)) + ' (mediana)' : '', embalar.length ? 'amb' : '') +
    kpi('embSt', 'Tempo para embalar', embH.length ? hUt(median(embH)).replace(/ \(.*\)/, '') : '—', embH.length ? 'mediana em horas úteis de ' + embH.length + ' pedidos ' + R.nome : 'nenhum embalado ' + R.nome) +
    kpi('embR', 'Embalados ' + R.nome, embR.length, 'pronto total') + '</div>' +
    (Object.keys(quemEmb).length ? '<div class="panel"><h3>Quem moveu para Pedidos prontos ' + esc(R.nome) + '</h3><p class="note">Quem clicou no Trello. Os ajudantes que embalaram entram pelo comentário FEITO: (ex.: "FEITO: BIA E DAVI - EMBALARAM 300 ECOBAGS") ou pelo campo Ajudante.</p>' + hb(quemEmb, 'emb:') + '</div>' : '') +
    (soMover.length ? '<h2>Comentário diz que está pronto (' + soMover.length + ')</h2><p class="note">O comentário mais recente, feito depois que o cartão entrou na lista atual, diz pronto, feito, entregue ou enviado. É um indício: confira e mova o cartão.</p>' + table('pcSoMover', soMover, ['pedido', 'etapa', 'coment', 'prazo', 'link'], { csv: true, title: 'Comentário diz pronto' }) : '') +
    '<h2>Prontos aguardando saída (' + prontos.length + ')</h2>' + table('pcProntos', prontos, ['pedido', 'aguarda', 'pago', 'pronto', 'prazo', 'coment', 'link'], { csv: true, title: 'Prontos aguardando saída' }) +
    '<h2>Concluídos ' + esc(R.nome) + ' (' + conc.length + ')</h2>' + table('pcConc', conc, ['pedido', 'saida', 'saidaem', 'pago', 'pronto', 'link'], { csv: true, sort: { k: 'saidaem', d: -1 }, title: 'Concluídos' });
  const map = { embR: ['Embalados ' + R.nome, embR, ['pedido', 'embalado', 'pronto', 'link']], embSt: ['Tempo para embalar ' + R.nome, embSt, ['emp', 'ped', 'cli', 'etini', 'etfim', 'etdur', 'etutil', 'link']], embalar: ['Aguardando embalar', embalar, ['pedido', 'espera', 'prazo', 'oper', 'link']], produzir: ['A produzir de verdade', produzir], soMover: ['Comentário diz pronto', soMover, ['pedido', 'etapa', 'coment', 'link']], prontosR: ['Ficaram prontos ' + R.nome, prontosR], prontos: ['Prontos aguardando saída', prontos, ['pedido', 'aguarda', 'pago', 'pronto', 'link']], conc: ['Concluídos ' + R.nome, conc, ['pedido', 'saida', 'saidaem', 'pago', 'link']] };
  Object.keys(quemEmb).forEach(k => map['emb:' + k] = ['Movidos para Pedidos prontos por ' + k, embR.filter(c => (c.embaladoPor || 'não registrado') === k), ['pedido', 'embalado', 'pronto', 'link']]);
  Object.keys(porAg).forEach(k => map['ag:' + k] = ['Prontos aguardando: ' + k, prontos.filter(c => c.aguarda === k), ['pedido', 'aguarda', 'pago', 'pronto', 'link']]);
  Object.keys(porTipo).forEach(k => map['tp:' + k] = ['Concluídos: ' + k, conc.filter(c => (M.SAIDA_N[c.saida.tipo] || c.saida.tipo) === k), ['pedido', 'saida', 'saidaem', 'pago', 'link']]);
  bindDrill(el, map);
}

/* ---------------- setores e equipe ---------------- */
let EQUIPE = null, equipeLoading = false;
async function loadEquipe() { if (equipeLoading || EQUIPE) return; equipeLoading = true; try { const d = db ? await db.doc('equipe/config').get() : null; EQUIPE = window.Equipe.valida(d && d.exists ? d.data() : null); } catch (e) { EQUIPE = window.Equipe.valida(null); } equipeLoading = false; if (MODEL) render(); }
const eqAtual = () => EQUIPE || window.Equipe.valida(null);
function pessoasTxt(c) { const p = window.Equipe.pessoasDe(eqAtual(), c); return { p, fz: p.fazendo.map(x => x.nome).join(', '), aj: p.ajudando.map(x => x.nome).join(', ') }; }
function capGrupo(cards, setores) {
  const m = MODEL; const d1 = dayN(m.now); const dias = []; for (let d = d1 - 1; dias.length < 10; d--) if (M.isBD(d)) dias.push(d);
  const per = {}; dias.forEach(d => per[d] = 0);
  for (const c of cards) if (c.concl && per[dayN(c.concl)] != null && c.setores.some(s => setores.includes(s))) per[dayN(c.concl)]++;
  const v = dias.map(d => per[d]); return { med: Math.max(1, Math.round(median(v))), media: Math.round(v.reduce((a, b) => a + b, 0) / dias.length * 10) / 10 };
}
function planoGrupo(all, setores, nDias) {
  const o = all.filter(c => c.status2 === 'produzir' && c.setores.some(s => setores.includes(s)));
  const key = c => [c.vencido ? 0 : 1, c.due || 9e15, c.chegada || 0];
  const cmp = (a, b) => { const x = key(a), y = key(b); for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] - y[i]; return 0; };
  const emProd = o.filter(c => c.g === 'prod').sort(cmp), filaA = o.filter(c => c.fila === 'A').sort(cmp), filaB = o.filter(c => c.fila === 'B' || c.fila === 'D').sort(cmp);
  const chegando = o.filter(c => c.g === 'pre' && c.prevCheg).sort(cmp), semMat = o.filter(c => c.g === 'pre' && !c.prevCheg);
  const cap = capGrupo(all, setores); const K = cap.med; const dias = proxDias(nDias || 5);
  const used = new Set(); const plan = dias.map(d => ({ d, itens: [] }));
  // em produção entra primeiro; depois fila A, fila B (com pendência) e o que chega, a partir do dia seguinte à chegada
  dias.forEach((d, i) => {
    const disp = emProd.concat(filaA, filaB, chegando.filter(c => c.prevCheg.day < d)).filter(c => !used.has(c.id));
    for (const c of disp) { if (plan[i].itens.length >= K) break; used.add(c.id); plan[i].itens.push({ c, atrasa: c.dueDay != null && c.dueDay < d, pend: c.fila === 'B' || c.fila === 'D', fut: c.g === 'pre' }); }
  });
  const sobra = emProd.concat(filaA, filaB, chegando).filter(c => !used.has(c.id));
  return { o, emProd, filaA, filaB, chegando, semMat, cap, K, plan, sobra, venc: o.filter(c => c.vencido) };
}
function vSetores(el) {
  if (!EQUIPE) loadEquipe();
  const eq = eqAtual(); const all = filt(MODEL.cards, { noPeriod: true });
  const usados = new Set(eq.grupos.flatMap(g => g.setores));
  const outros = Object.keys(SECTOR_N).filter(s => !usados.has(s));
  const grupos = eq.grupos.concat([{ id: 'outros', nome: 'Outros setores e sem setor', setores: outros, resp: eq.gerente, apoio: [], outros: true }]);
  const P = grupos.map(g => Object.assign({ g }, planoGrupo(all, g.setores, 5)));
  const item = x => { const pt = pessoasTxt(x.c); return '<li data-id="' + esc(x.c.id) + '" class="' + (x.atrasa ? 'risk' : '') + '"><b>' + esc(pedidoTxt(x.c)) + '</b> ' + esc(x.c.cliente) + '<span class="cr-m">' + (x.c.g === 'prod' ? '<span class="pill">em produção</span>' : '') + (x.pend ? '<span class="pill" title="' + esc((x.c.falta || []).join('; ')) + '">pendência: ' + esc(((x.c.falta || [])[0] || 'conferir').slice(0, 28)) + '</span>' : '') + (x.fut ? '<span class="pill og-transp">chega ' + esc(fmtD(M.dayStart(x.c.prevCheg.day) + 12 * 3600e3)) + '</span>' : '') + (pt.fz ? '<span class="pill og-estoque">fazendo: ' + esc(pt.fz) + '</span>' : '') + (pt.aj ? '<span class="pill">ajuda: ' + esc(pt.aj) + '</span>' : '') + '<span class="due' + (x.c.vencido ? ' v' : x.atrasa ? ' h' : '') + '">' + (x.c.due ? esc(fmtD(x.c.due)) : 'sem prazo') + '</span></span></li>'; };
  const col = (t, itens, nota) => '<div class="sg-c"><h4>' + esc(t) + ' · ' + itens.length + (itens.length === 1 ? ' pedido' : ' pedidos') + '</h4>' + (nota ? '<p class="note">' + nota + '</p>' : '') + '<ol class="cr-l">' + (itens.map(item).join('') || '<li class="note" style="cursor:default">Nada programado.</li>') + '</ol></div>';
  const painel = X => {
    const g = X.g; const hoje = X.plan[0], amanha = X.plan[1], prox = X.plan.slice(2);
    const atr = X.plan.reduce((n, p) => n + p.itens.filter(i => i.atrasa).length, 0);
    return '<section class="panel sg" id="sg-' + esc(g.id) + '"><div class="sg-h"><div><h3>' + esc(g.nome) + '</h3><p class="note">' + (g.outros ? 'Técnicas sem equipe definida (' + esc(g.setores.map(s => SECTOR_N[s]).join(', ')) + '). Responsável: ' + esc(g.resp.join(', ') || 'gerente') : 'Responsável: <b>' + esc(g.resp.join(', ') || 'não definido') + '</b>' + (g.apoio.length ? ' · apoio se precisar: ' + esc(g.apoio.join(', ')) : '') + ' · técnicas: ' + esc(g.setores.map(s => SECTOR_N[s] || s).join(', '))) + '</p></div>' +
      '<div class="sg-n"><span><b>' + X.o.length + '</b> a produzir</span><span><b>' + X.emProd.length + '</b> em produção</span><span><b class="' + (X.venc.length ? 'r' : '') + '">' + X.venc.length + '</b> atrasados</span><span><b>' + X.K + '</b>/dia capacidade</span></div></div>' +
      (atr || X.sobra.length ? '<div class="banner" style="margin:10px 0">' + (atr ? atr + ' pedido(s) só cabem depois do prazo. ' : '') + (X.sobra.length ? X.sobra.length + ' não cabem nos próximos 5 dias úteis com a capacidade atual: reforçar com o apoio, hora extra ou terceirizar.' : '') + '</div>' : '') +
      '<div class="sg-cols">' + col('Hoje · ' + diaNome(hoje.d), hoje.itens) + col('Amanhã · ' + diaNome(amanha.d), amanha.itens) + col('Próximos dias', prox.flatMap(p => p.itens.map(i => Object.assign({}, i, { dia: p.d }))), prox.map(p => diaNome(p.d)).join(', ')) + '</div>' +
      (X.semMat.length ? '<p class="note" style="margin-top:8px">Mais ' + X.semMat.length + ' pedido(s) deste setor ainda sem material e sem previsão de chegada.</p>' : '') + '</section>';
  };
  // quem está fazendo
  const abertos = all.filter(c => c.open && M.OPEN_G.has(c.g));
  const porPessoa = new Map();
  for (const c of abertos) { const p = window.Equipe.pessoasDe(eq, c); p.fazendo.forEach(x => { const r = porPessoa.get(x.nome) || { fz: [], aj: [] }; r.fz.push(c); porPessoa.set(x.nome, r); }); p.ajudando.forEach(x => { const r = porPessoa.get(x.nome) || { fz: [], aj: [] }; r.aj.push(c); porPessoa.set(x.nome, r); }); }
  const todos = [...new Set(eq.grupos.flatMap(g => g.resp.concat(g.apoio)).concat(eq.ajudantes, eq.estoque, eq.gerente))];
  const papel = n => { const r = []; eq.grupos.forEach(g => { if (g.resp.includes(n)) r.push(g.nome); if (g.apoio.includes(n)) r.push('apoio ' + g.nome); }); if (eq.ajudantes.includes(n)) r.push('ajudante'); if (eq.estoque.includes(n)) r.push('estoque'); if (eq.gerente.includes(n)) r.push('gerente geral'); return r.join(' · '); };
  const linhas = todos.map(n => { const r = porPessoa.get(n) || { fz: [], aj: [] }; return '<tr><td><b>' + esc(n) + '</b><div class="note">' + esc(papel(n)) + '</div></td><td>' + (r.fz.map(c => '<a href="#" data-pid="' + esc(c.id) + '">' + esc(pedidoTxt(c)) + '</a>').join(', ') || '<span class="note">—</span>') + '</td><td>' + (r.aj.map(c => '<a href="#" data-pid="' + esc(c.id) + '">' + esc(pedidoTxt(c)) + '</a>').join(', ') || '<span class="note">—</span>') + '</td></tr>'; }).join('');
  const comNome = abertos.filter(c => c.g === 'prod').filter(c => { const p = window.Equipe.pessoasDe(eq, c); return p.fazendo.length || p.ajudando.length; }).length;
  const emProdTot = abertos.filter(c => c.g === 'prod').length;
  el.innerHTML = '<div class="dateline"><span class="note">Distribuição sugerida dos pedidos por setor para hoje, amanhã e os próximos dias úteis, pela capacidade real de cada setor (mediana de pedidos prontos por dia nos últimos 10 dias úteis). Ordem: em produção, fila pronta, fila com pendência e o que chega, atrasados e prazo mais curto primeiro. É uma sugestão; nada é mudado no Trello.</span>' + (pode('equipe') ? '<a href="/configuracoes#equipe">Editar equipe</a>' : '') + '</div>' +
    '<nav class="chips">' + P.map(X => '<a class="pill" href="#sg-' + esc(X.g.id) + '" data-sg="' + esc(X.g.id) + '">' + esc(X.g.nome) + ' · ' + X.o.length + '</a>').join('') + '</nav>' +
    P.filter(X => !X.g.outros || X.o.length).map(painel).join('') +
    '<h2>Quem está fazendo</h2><p class="note">' + comNome + ' de ' + emProdTot + ' pedidos em produção têm alguém registrado. Para registrar, a equipe escreve um comentário no cartão, por exemplo <b>FAZENDO: RUAN</b> e <b>AJUDANDO: BIA, DAVI</b>, ou adiciona a pessoa como membro do cartão. Vale o que foi escrito depois que o cartão entrou na etapa atual.</p>' +
    '<div class="scroll"><table><thead><tr><th>Pessoa</th><th>Fazendo</th><th>Ajudando</th></tr></thead><tbody>' + linhas + '</tbody></table></div>';
  el.querySelectorAll('[data-pid]').forEach(a => a.onclick = e => { e.preventDefault(); openCard(a.dataset.pid); });
  el.querySelectorAll('[data-sg]').forEach(a => a.onclick = e => { e.preventDefault(); const t = document.getElementById('sg-' + a.dataset.sg); if (t) t.scrollIntoView({ behavior: 'smooth' }); });
  el.querySelectorAll('.cr-l li[data-id]').forEach(li => li.onclick = () => openCard(li.dataset.id));
}

/* ---------------- gravações por técnica ---------------- */
function vGravacoes(el) {
  const m = MODEL; const R = perRange(); const all = filt(m.cards, { noPeriod: true }); const o = all.filter(c => c.open && M.OPEN_G.has(c.g));
  const inR = t => t != null && t >= R.a && t <= R.b;
  const keys = Object.keys(SECTOR_N).filter(s => all.some(c => c.setores.includes(s)));
  const stats = keys.map(s => {
    const cs = o.filter(c => c.setores.includes(s)); const pr = all.filter(c => c.setores.includes(s) && inR(c.concl)); const en = all.filter(c => c.setores.includes(s) && inR(c.created));
    const ciclo = all.filter(c => c.setores.includes(s) && c.chegada && c.concl && c.concl >= m.wStart).map(c => bdBetween(c.chegada, c.concl));
    return { s, cs, fila: cs.filter(c => c.fila === 'A' || c.fila === 'B'), prod: cs.filter(c => c.g === 'prod'), venc: cs.filter(c => c.vencido), pr, en, pecas: cs.reduce((a, c) => a + (c.qtd || 0), 0), pecasPr: pr.reduce((a, c) => a + (c.qtd || 0), 0), ciclo: ciclo.length ? median(ciclo) : null, nCiclo: ciclo.length };
  }).sort((a, b) => (b.s === 'ND' ? -1 : 0) - (a.s === 'ND' ? -1 : 0) || b.cs.length - a.cs.length);
  const D = {}; stats.forEach((x, i) => { D['a' + i] = [SECTOR_N[x.s] + ': em aberto', x.cs, ['sev', 'pedido', 'etapa', 'prazo']]; D['f' + i] = [SECTOR_N[x.s] + ': material na casa para fazer', x.fila, ['sev', 'pedido', 'chegou', 'prazo']]; D['p' + i] = [SECTOR_N[x.s] + ': em produção', x.prod, ['sev', 'pedido', 'espera', 'prazo']]; D['v' + i] = [SECTOR_N[x.s] + ': atrasados', x.venc, ['sev', 'pedido', 'etapa', 'prazo']]; D['r' + i] = [SECTOR_N[x.s] + ': prontos ' + R.nome, x.pr, ['pedido', 'chegou', 'pronto', 'ciclo']]; });
  const nLinks = o.filter(c => c.links.length).length;
  el.innerHTML = '<div class="dateline"><span class="note">Técnica de gravação pelo campo do cartão (caixas de setor), pela etiqueta ou, se não houver, pelo texto da descrição. Um pedido com duas técnicas conta nas duas. Prontos e entradas contam ' + esc(R.nome) + '.</span>' + perSeg() + '</div>' +
    '<div class="people">' + stats.map((x, i) => '<article class="pc"><div class="pc-h"><span class="av lg" style="background:' + (x.s === 'ND' ? '#b8aea6' : avCor(x.s)) + '">' + esc(SECTOR_N[x.s].slice(0, 2).toUpperCase()) + '</span><span><b>' + esc(SECTOR_N[x.s]) + '</b><small>' + x.cs.length + ' em aberto · ' + x.pecas.toLocaleString('pt-BR') + ' peças</small></span></div>' +
      '<div class="pc-n"><button type="button" data-drill="f' + i + '"><b>' + x.fila.length + '</b><span>na casa p/ fazer</span></button><button type="button" data-drill="p' + i + '"><b>' + x.prod.length + '</b><span>em produção</span></button><button type="button" class="r" data-drill="v' + i + '"><b>' + x.venc.length + '</b><span>atrasados</span></button><button type="button" data-drill="r' + i + '"><b>' + x.pr.length + '</b><span>prontos</span></button></div>' +
      '<p class="note">' + (x.ciclo != null ? 'Da chegada do material ao pronto: mediana de ' + String(x.ciclo).replace('.', ',') + ' dias úteis (' + x.nCiclo + ' pedidos).' : 'Sem pedidos concluídos com data de chegada no histórico.') + (x.pecasPr ? ' ' + x.pecasPr.toLocaleString('pt-BR') + ' peças prontas ' + esc(R.nome) + '.' : '') + (x.s === 'ND' ? ' Cartões sem etiqueta nem campo de técnica. Na Evolute, os cartões abertos não usam etiqueta de setor.' : '') + '</p>' +
      '<p class="note"><a href="#" data-drill="a' + i + '">Ver os ' + x.cs.length + ' pedidos</a></p></article>').join('') + '</div>' +
    '<p class="note" style="margin-top:14px">Links nos cartões: ' + nLinks + ' pedidos abertos têm links na descrição (páginas de produto do fornecedor, pastas de arte). Os links e anexos de cada pedido aparecem na ficha do pedido, com o botão "Ver anexos e links". O painel não abre o conteúdo dos arquivos de arte.</p>';
  el.querySelectorAll('[data-per]').forEach(b => b.onclick = () => { PER = b.dataset.per; LS.set('painel.per', PER); render(); });
  bindDrill(el, D);
}
const perSeg = () => '<div class="seg" role="group" aria-label="Período">' + PERS.map(([k, n]) => '<button type="button" data-per="' + k + '" aria-pressed="' + (PER === k) + '">' + n + '</button>').join('') + '</div>';

/* ---------------- relatório ---------------- */
// relatório do dia: meta x realizado, o que ficou pronto e saiu, material que chegou e quem fez o quê hoje
function relatorioDiaHtml(all) {
  const X = metaDoDia(all); const hoje = X.hoje; const ehHoje = t => t != null && dayN(t) === hoje;
  const chegou = all.filter(c => (c.entrouChegou || []).some(ehHoje));
  const noFiltro = new Set(all); const regs = registrosTodos().filter(x => ehHoje(x._rg.t) && noFiltro.has(Object.getPrototypeOf(x)));
  const pess = new Map(); for (const x of regs) for (const pp of x._rg.pessoas) { const q = pess.get(pp.nome) || { n: pp.nome, ped: new Set(), qtd: 0, aj: pp.papel === 'ajudante', tec: new Set() }; q.ped.add(x.id); q.qtd += x._rg.qtd || 0; (x._rg.tec || []).forEach(t => q.tec.add(SECTOR_N[t] || t)); pess.set(pp.nome, q); }
  const tecDe = c => c.setores.filter(x => x !== 'ND').map(x => SECTOR_N[x] || x).join(', ');
  const lin = (c, extra) => '<tr><td>' + esc(pedidoTxt(c)) + '</td><td>' + esc(c.empresa) + '</td><td>' + esc(c.cliente) + '</td><td>' + esc(tecDe(c)) + '</td><td>' + esc(extra || '') + '</td></tr>';
  const tab = (rows, h5) => rows.length ? '<table><thead><tr><th>Pedido</th><th>Empresa</th><th>Cliente</th><th>Técnica</th><th>' + h5 + '</th></tr></thead><tbody>' + rows.join('') + '</tbody></table>' : '<p class="n">Nenhum.</p>';
  const pct = (v, mt) => mt ? Math.round(100 * v / mt) + '%' : '—';
  return '<h2>Meta do dia</h2><div class="k"><div>Prontos produção hoje<b>' + X.prontosHoje.length + ' / ' + X.metaProd + '</b><span class="n">' + pct(X.prontosHoje.length, X.metaProd) + ' da meta' + (X.manual ? ', ajustada pela gestão' : ', sugerida') + '</span></div><div>Embalados hoje<b>' + all.filter(c => c.embalado && dayN(c.embalado) === hoje).length + '</b><span class="n">pronto total</span></div><div>Saídas hoje<b>' + X.saidasHoje.length + ' / ' + X.metaSaida + '</b><span class="n">' + pct(X.saidasHoje.length, X.metaSaida) + ' da meta</span></div><div>Em produção agora<b>' + X.emProd.length + '</b><span class="n">' + X.emProd.filter(c => c.vencido).length + (X.emProd.filter(c => c.vencido).length === 1 ? ' atrasado' : ' atrasados') + '</span></div><div>Material chegou hoje<b>' + chegou.length + '</b><span class="n">entradas em Material chegou/separado</span></div></div>' +
    '<h2>Ficaram prontos hoje (' + X.prontosHoje.length + ')</h2>' + tab(X.prontosHoje.map(c => lin(c, fmtDT(c.concl).slice(-5))), 'Hora') +
    '<h2>Saíram hoje (' + X.saidasHoje.length + ')</h2>' + tab(X.saidasHoje.map(c => lin(c, c.saida.tipo)), 'Como') +
    '<h2>Material que chegou hoje (' + chegou.length + ')</h2>' + tab(chegou.map(c => lin(c, STAGES[c.stage] ? STAGES[c.stage].n : '')), 'Etapa agora') +
    '<h2>Quem fez o quê hoje</h2>' + (pess.size ? '<table><thead><tr><th>Pessoa</th><th>Pedidos</th><th>Peças</th><th>Técnicas</th></tr></thead><tbody>' + [...pess.values()].sort((a, b) => b.ped.size - a.ped.size || b.qtd - a.qtd).map(q => '<tr><td>' + esc(q.n) + (q.aj ? ' <span class="n">(ajudante)</span>' : '') + '</td><td>' + q.ped.size + '</td><td>' + (q.qtd || '—') + '</td><td>' + esc([...q.tec].join(', ')) + '</td></tr>').join('') + '</tbody></table><p class="n">Pelos comentários FEITO: e pelos campos Operador/Ajudante e membros dos cartões.</p>' : '<p class="n">Ninguém registrou produção hoje (comentário FEITO: ou campos Operador/Ajudante).</p>') +
    (X.lista.length ? '<h2>Ainda falta para bater a meta (' + X.falta + ')</h2>' + tab(X.lista.map(c => lin(c, c.vencido ? 'atrasado' : c.venceHoje ? 'vence hoje' : fmtD(c.due))), 'Prazo') : '');
}
function relatorioHtml(per) {
  const m = MODEL; const all = filt(m.cards, { noPeriod: true }); const o = all.filter(c => c.open && M.OPEN_G.has(c.g)); const R = perRange(per); const inR = t => t != null && t >= R.a && t <= R.b; const dia = per === 'hoje';
  const P_ = previsao(all); const C = cronograma(all, 5);
  const qn = F.quadro === 'FG' ? 'Fortune Geral' : F.quadro === 'EV' ? 'Produção Evolute' : 'Fortune, RMB e Evolute';
  const acao = o.filter(c => c.sevN >= 3).sort((a, b) => b.urg - a.urg).slice(0, 20);
  const row = c => '<tr><td>' + esc(pedidoTxt(c)) + '</td><td>' + esc(c.cliente) + '</td><td>' + esc(c.vend || '') + '</td><td>' + esc(STAGES[c.stage].n) + '</td><td>' + esc(fmtD(c.due)) + (c.vencido ? ' (vencido)' : '') + '</td><td>' + esc((c.alertas || [])[0] ? c.alertas[0].txt : '') + '</td></tr>';
  const sec = Object.keys(SECTOR_N).map(s => ({ s, n: o.filter(c => c.setores.includes(s)).length, f: o.filter(c => c.setores.includes(s) && (c.fila === 'A' || c.fila === 'B')).length, p: all.filter(c => c.setores.includes(s) && inR(c.concl)).length })).filter(x => x.n || x.p);
  return '<!DOCTYPE html><html lang="pt-BR"><head><meta charset="utf-8"><title>Relatório de produção ' + esc(fmtDY(m.now)) + '</title><style>body{font:13px/1.45 Inter,Arial,sans-serif;color:#1c1917;margin:28px;max-width:1000px}h1{font:400 28px Georgia,serif;margin:0}h2{font:400 20px Georgia,serif;margin:22px 0 6px;border-bottom:2px solid #c4673f;padding-bottom:3px}table{border-collapse:collapse;width:100%;font-size:12px}th,td{border-bottom:1px solid #e5ded8;padding:5px 6px;text-align:left;vertical-align:top}th{font-size:10.5px;text-transform:uppercase;color:#6f6862}.k{display:grid;grid-template-columns:repeat(auto-fit,minmax(170px,1fr));gap:8px}.k div{border:1px solid #e5ded8;border-radius:8px;padding:8px}.k b{display:block;font:400 26px Georgia,serif}.n{color:#6f6862;font-size:11.5px}.al{border:1px solid #b45309;background:#fdf6ea;padding:8px 10px;border-radius:8px}@page{size:A4;margin:12mm}@media print{body{margin:0}h2{break-after:avoid}tr,.k div{break-inside:avoid}}.lg{display:flex;gap:14px;align-items:center;margin-bottom:10px}.lg img{height:36px;width:auto}*{-webkit-print-color-adjust:exact;print-color-adjust:exact}</style></head><body>' +
    '<div class="lg"><img src="' + location.origin + '/img/logo-fortune-dia.png" alt="Fortune Brindes"><img src="' + location.origin + '/img/logo-evolute-dia.png" alt="Evolute Brindes"></div>' + '<h1>' + (dia ? 'Relatório do dia ' + esc(fmtDY(m.now)) : 'Relatório de produção') + ' · ' + esc(qn) + '</h1><p class="n">Gerado em ' + esc(fmtDT(Date.now())) + ' (Brasília) a partir da leitura do Trello de ' + esc(fmtDT(RAW.fetchedAt)) + '. Período dos eventos: ' + esc(R.nome) + '.</p>' +
    '<div class="k"><div>Em aberto<b>' + o.length + '</b></div><div>Atrasados<b>' + o.filter(c => c.vencido).length + '</b></div><div>Entraram ' + esc(R.nome) + '<b>' + all.filter(c => inR(c.created)).length + '</b></div><div>Ficaram prontos ' + esc(R.nome) + '<b>' + all.filter(c => inR(c.concl)).length + '</b></div></div>' +
    (dia ? relatorioDiaHtml(all) : '') +
    ((P_.alertaHoje || P_.alertaAmanha) ? '<p class="al"><b>Alerta de carga:</b> hoje ' + P_.rows[0].carga + ' e amanhã ' + P_.rows[1].carga + ' pedidos vencem, para uma capacidade média de ' + P_.cap.med + ' por dia.</p>' : '') +
    '<h2>Pedidos que precisam de ação</h2><table><thead><tr><th>Pedido</th><th>Cliente</th><th>Vendedor</th><th>Etapa</th><th>Prazo</th><th>Motivo</th></tr></thead><tbody>' + acao.map(row).join('') + '</tbody></table>' +
    '<h2>Previsão dos próximos 5 dias úteis</h2><table><thead><tr><th>Dia</th><th>Vencem</th><th>Com material</th><th>Sem material</th><th>Material previsto</th></tr></thead><tbody>' + P_.rows.slice(0, 5).map((r, i) => '<tr><td>' + esc(i === 0 ? 'Hoje (com atrasados)' : diaNome(r.d)) + '</td><td>' + r.carga + '</td><td>' + r.casa.length + '</td><td>' + r.sem.length + '</td><td>' + r.chega.length + '</td></tr>').join('') + '</tbody></table><p class="n">Capacidade média: ' + P_.cap.med + ' pedidos concluídos por dia útil (últimos 10 dias úteis).</p>' +
    '<h2>Cronograma sugerido</h2>' + C.plan.map(p => '<p><b>' + esc(diaNome(p.d)) + '</b> (' + p.itens.length + '): ' + esc(p.itens.map(x => pedidoTxt(x.c) + ' ' + x.c.cliente + (x.atrasa ? ' [passa do prazo]' : '')).join(' · ') || '—') + '</p>').join('') +
    '<h2>Por técnica de gravação</h2><table><thead><tr><th>Técnica</th><th>Em aberto</th><th>Na casa p/ fazer</th><th>Prontos ' + esc(R.nome) + '</th></tr></thead><tbody>' + sec.map(x => '<tr><td>' + esc(SECTOR_N[x.s]) + '</td><td>' + x.n + '</td><td>' + x.f + '</td><td>' + x.p + '</td></tr>').join('') + '</tbody></table>' +
    '<p class="n" style="margin-top:20px">Fonte: quadros FORTUNE GERAL e PRODUCAO EVOLUTE no Trello. Dias úteis sem descontar feriados.</p></body></html>';
}
let REL_PER = 'hoje';
async function gerarRelatorio(per) {
  if (!pode('relatorio')) return;
  if (per) REL_PER = per; if (!METAS) await loadMetas();
  const html = relatorioHtml(REL_PER); const name = (REL_PER === 'hoje' ? 'relatorio-do-dia-' : 'relatorio-producao-') + fmtDY(Date.now()).replace(/\//g, '-') + '.html';
  $('#dlg').classList.remove('drawer'); $('#dlgT').textContent = REL_PER === 'hoje' ? 'Relatório do dia' : 'Relatório de produção'; $('#dlgCsv').style.display = 'none';
  $('#dlgB').innerHTML = '<div class="toolbar"><div class="seg" role="group" aria-label="Relatório">' + [['hoje', 'Do dia (hoje)'], ['ontem', 'Ontem'], ['semana', 'Semana'], ['mes', 'Mês']].map(([k, n]) => '<button type="button" data-rel="' + k + '" aria-pressed="' + (REL_PER === k) + '">' + n + '</button>').join('') + '</div><button type="button" class="pri" id="relBaixar">Baixar arquivo (HTML)</button><button type="button" id="relImprimir">Baixar PDF</button></div><iframe id="relFrame" title="Relatório" style="width:100%;height:70vh;border:1px solid var(--line);border-radius:10px;background:#fff"></iframe>';
  $('#relFrame').srcdoc = html;
  $('#relBaixar').onclick = async () => { if (dl) { try { await dl.save({ filename: name, data: html }); return; } catch (e) { try { await dl.save({ filename: name, data: new Blob([html], { type: 'text/html' }) }); return; } catch (e2) { } } } toast('Não foi possível baixar nesta visualização.'); };
  $('#dlgB').querySelectorAll('[data-rel]').forEach(b => b.onclick = () => gerarRelatorio(b.dataset.rel));
  $('#relImprimir').onclick = () => { try { const w = $('#relFrame').contentWindow; w.document.title = name.replace(/\.html$/, ''); w.print(); } catch (e) { toast('Use o botão Baixar e imprima pelo navegador.'); } };
  if (!$('#dlg').open) $('#dlg').showModal();
}

/* ---------------- funil em kanban ---------------- */
// empresa do pedido: cor própria para separar Fortune, Evolute e RMB na visão Juntos
const empCls = c => 'e-' + (c.empresa === 'Evolute' ? 'ev' : c.empresa === 'RMB' ? 'rmb' : 'fo');
const empTag = c => '<span class="eb ' + empCls(c) + '">' + esc(c.empresa) + '</span>';
function kcard(c) {
  const due = c.due == null ? '<span class="due">sem prazo</span>' : '<span class="due' + (c.vencido ? ' v' : c.venceHoje ? ' h' : '') + '">' + (c.vencido ? c.diasAtraso + 'du atraso' : c.venceHoje ? 'hoje' : esc(fmtD(c.due))) + '</span>';
  return '<button type="button" class="kc s-' + (c.sev || 'none') + ' ' + empCls(c) + '" data-id="' + esc(c.id) + '"><span class="t1"><span class="emp">' + esc(pedidoTxt(c)) + '</span>' + empTag(c) + (c.esperaDU != null ? '<span>' + esc(esperaTxt(c)) + ' na etapa</span>' : '') + '</span><span class="cli">' + esc(c.cliente || c.nome) + '</span><span class="t3">' + (c.vend ? avHtml(c.vend) : '') + c.setores.slice(0, 2).map(s => '<span class="pill">' + esc(SECTOR_N[s]) + '</span>').join('') + (c.setores.length > 2 ? '<span class="pill">+' + (c.setores.length - 2) + '</span>' : '') + due + '</span></button>';
}
function vFunil(el) {
  const m = MODEL; const G = [['pre', 'Antes do material'], ['casa', 'Material na empresa'], ['prod', 'Em produção'], ['bloq', 'Pendente'], ['concl', 'Pronto, aguardando entrega']];
  const cs = filt(m.cards.filter(c => c.open && G.some(g => g[0] === c.g)));
  const LIM = 40; const more = {};
  const html = G.map(([g, gn]) => {
    const stg = Object.keys(STAGES).filter(s => STAGES[s].g === g && cs.some(c => c.stage === s)).sort((a, b) => (STAGES[a].o || 0) - (STAGES[b].o || 0));
    if (!stg.length) return '';
    return '<div class="kb-g"><div class="kb-gh">' + esc(gn) + ' · ' + cs.filter(c => c.g === g).length + '</div><div class="kb-cols">' + stg.map(s => {
      const xs = cs.filter(c => c.stage === s).sort((a, b) => b.urg - a.urg); const vv = xs.filter(c => c.vencido).length; more[s] = xs;
      return '<section class="kb-col" aria-label="' + esc(STAGES[s].n) + '"><div class="kb-ch"><b>' + esc(STAGES[s].n) + '</b>' + (vv ? '<span class="r">' + vv + ' atras.</span>' : '') + '<span class="c">' + xs.length + '</span></div><div class="kb-body">' + xs.slice(0, LIM).map(kcard).join('') + (xs.length > LIM ? '<button type="button" class="kb-more" data-more="' + s + '">Ver todos os ' + xs.length + '</button>' : '') + '</div></section>';
    }).join('') + '</div></div>';
  }).join('');
  el.innerHTML = '<div class="dateline"><span class="note">Cada coluna é uma etapa do Trello. A faixa colorida à esquerda mostra a gravidade e a de cima, a empresa; dentro da coluna, os mais urgentes ficam em cima. Clique num cartão para abrir a ficha do pedido.' + esc(periodTxt()) + '</span><span class="legend"><span><i style="background:var(--cla)"></i>Crítico</span><span><i style="background:#e8836f"></i>Alto</span><span><i style="background:var(--amb)"></i>Médio</span><span><i style="background:#b8aea6"></i>Baixo</span><span class="eb e-fo">Fortune</span><span class="eb e-ev">Evolute</span><span class="eb e-rmb">RMB</span></span></div>' +
    (cs.length ? '<div class="kb-wrap"><div class="kb-groups">' + html + '</div></div>' : '<p class="note">Nenhum pedido com estes filtros.</p>');
  el.querySelectorAll('[data-more]').forEach(b => b.onclick = e => { e.stopPropagation(); openList(STAGES[b.dataset.more].n, more[b.dataset.more]); });
}

/* ---------------- equipe e carteira ---------------- */
function vCarteira(el) {
  const m = MODEL; const o = filt(m.open); const R = perRange();
  const conc = filt(m.cards, { noPeriod: true }).filter(c => c.concl != null && c.concl >= R.a);
  const by = {};
  for (const c of o) { const k = c.vend || '(sem vendedor)'; (by[k] = by[k] || { cs: [], conc: [] }).cs.push(c); }
  for (const c of conc) { const k = c.vend || '(sem vendedor)'; (by[k] = by[k] || { cs: [], conc: [] }).conc.push(c); }
  const rows = Object.entries(by).sort((a, b) => b[1].cs.length - a[1].cs.length);
  const GC = { pre: '#d9cfc6', casa: 'var(--amb)', prod: 'var(--acc)', bloq: 'var(--cla)' };
  const D = {};
  el.innerHTML = '<div class="dateline"><span class="note">Carteira de cada vendedor (pelo nome no título do cartão). Concluídos contam ' + esc(R.nome) + '.</span><div class="seg" role="group" aria-label="Período">' + PERS.map(([k, n]) => '<button type="button" data-per="' + k + '" aria-pressed="' + (PER === k) + '">' + n + '</button>').join('') + '</div></div>' +
    legend([{ name: 'Antes do material', color: GC.pre }, { name: 'Material na empresa', color: GC.casa }, { name: 'Em produção', color: GC.prod }, { name: 'Pendente', color: GC.bloq }]) +
    '<div class="people">' + rows.map(([k, x], i) => {
      const v = x.cs.filter(c => c.vencido), h = x.cs.filter(c => c.venceHoje), b = x.cs.filter(c => c.bloq.length);
      D['a' + i] = ['Carteira de ' + k + ': em aberto', x.cs]; D['v' + i] = ['Carteira de ' + k + ': atrasados', v]; D['h' + i] = ['Carteira de ' + k + ': vencem hoje', h]; D['c' + i] = ['Carteira de ' + k + ': concluídos ' + R.nome, x.conc, ['emp', 'ped', 'cli', 'setor', 'conc', 'prim', 'atual', 'nmud', 'sit', 'link']];
      const n = Math.max(1, x.cs.length);
      const top = x.cs.slice().sort((a, b2) => b2.urg - a.urg).slice(0, 3);
      return '<article class="pc"><div class="pc-h">' + avHtml(k, 'lg') + '<span><b>' + esc(k) + '</b><small>' + x.cs.length + ' pedidos em aberto · ' + x.cs.reduce((s, c) => s + (c.qtd || 0), 0).toLocaleString('pt-BR') + ' peças</small></span></div>' +
        '<div class="pc-n"><button type="button" data-drill="a' + i + '"><b>' + x.cs.length + '</b><span>abertos</span></button><button type="button" class="r" data-drill="v' + i + '"><b>' + v.length + '</b><span>atrasados</span></button><button type="button" class="a" data-drill="h' + i + '"><b>' + h.length + '</b><span>vencem hoje</span></button><button type="button" data-drill="c' + i + '"><b>' + x.conc.length + '</b><span>concluídos</span></button></div>' +
        '<div class="stack-bar" title="Distribuição por etapa">' + Object.keys(GC).map(g => { const q = x.cs.filter(c => c.g === g).length; return q ? '<i style="display:block;width:' + (100 * q / n).toFixed(1) + '%;background:' + GC[g] + '" title="' + esc(GROUPS[g] + ': ' + q) + '"></i>' : ''; }).join('') + '</div>' +
        (top.length ? '<ul>' + top.map(c => '<li data-id="' + esc(c.id) + '">' + sevHtml(c.sev) + ' <span><b>' + esc(pedidoTxt(c)) + '</b> ' + esc(c.cliente) + '</span></li>').join('') + '</ul>' : '<p class="note">Sem pedidos em aberto.</p>') +
        (b.length ? '<p class="note">' + b.length + ' com bloqueio registrado.</p>' : '') + '</article>';
    }).join('') + '</div>';
  el.querySelectorAll('[data-per]').forEach(b => b.onclick = () => { PER = b.dataset.per; LS.set('painel.per', PER); render(); });
  bindDrill(el, D);
}

function vPedidos(el) {
  const m = MODEL; const incl = LS.get('painel.inclConcl') || false;
  const base = m.cards.filter(c => c.open && (M.OPEN_G.has(c.g) || (incl && c.g === 'concl')));
  const cs = filt(base);
  // pedidos únicos x cartões x operações x unidades
  const keyOf = c => c.bk + ':' + (c.nums.length ? c.nums.join('/') : c.id);
  const ped = new Set(cs.map(keyOf)); const ops = cs.reduce((s, c) => s + c.ops, 0); const pcs = cs.reduce((s, c) => s + (c.qtd || 0), 0); const pcsN = cs.filter(c => c.qtd).length;
  el.innerHTML = '<h2>Pedidos</h2><p class="note">Situação atual.' + esc(periodTxt()) + ' Clique numa linha para ver o cartão e sua linha do tempo.</p>' +
    '<div class="kpis"><div class="kpi"><span class="l">Pedidos únicos</span><span class="v">' + ped.size + '</span><span class="k">pelo nº no título (quadro + número)</span></div><div class="kpi"><span class="l">Cartões</span><span class="v">' + cs.length + '</span><span class="k">1 cartão por pedido na maioria dos casos</span></div><div class="kpi"><span class="l">Operações</span><span class="v">' + ops + '</span><span class="k">setores de gravação somados</span></div><div class="kpi"><span class="l">Peças</span><span class="v">' + pcs.toLocaleString('pt-BR') + '</span><span class="k">somadas da descrição em ' + pcsN + ' de ' + cs.length + ' cartões</span></div></div>' +
    '<div class="toolbar"><label style="display:flex;gap:6px;align-items:center"><input type="checkbox" id="chkConcl"' + (incl ? ' checked' : '') + ' style="min-height:auto"> Incluir prontos aguardando expedição/entrega</label>' + csvBtn('pedidos') + '</div>' +
    table('pedidos', cs, ['sev', 'pedido', 'etapa', 'prazo', 'origem', 'chegou'], { sort: { k: 'prazo', d: 1 }, title: 'Pedidos', csv: true });
  $('#chkConcl').onchange = e => { LS.set('painel.inclConcl', e.target.checked); render(); };
}

/* ---------------- previsão de chegada do material ---------------- */
// Pedidos esperando material de compra: listas de compras/comprado/aguardando chegar/pendência de mercadoria,
// ou qualquer pedido antes do material que tenha previsão escrita ou informação de transporte.
const MAT_STAGES = new Set(['compras', 'comprado', 'aguard_chegada', 'pendencia_merc']);
function previsaoMat(o) {
  const m = MODEL, hoje = dayN(m.now); let amanha = hoje + 1; while (!M.isBD(amanha)) amanha++;
  const lim = M.addBD(hoje, 5);
  const esp = o.filter(c => c.g === 'pre' && (MAT_STAGES.has(c.stage) || c.prevCheg || (c.logist && c.logist.k)));
  for (const c of esp) {
    const p = c.prevCheg, lk = c.logist ? c.logist.k : '';
    if (!p) c._pv = { k: 'sem', ord: 8, cls: 'medio', txt: 'Sem previsão escrita' };
    else if (p.day < hoje) c._pv = { k: 'vencida', ord: 0, cls: lk === 'coletado' || lk === 'entregue' ? 'medio' : 'alto', txt: 'Previsão era ' + fmtD(M.dayStart(p.day) + 12 * 3600e3) + ' e não chegou (' + M.bdBetween(M.dayStart(p.day) + 12 * 3600e3, m.now) + ' du)' };
    else if (p.day === hoje) c._pv = { k: 'hoje', ord: 1, cls: 'baixo', txt: 'Previsto para hoje' };
    else if (p.day === amanha) c._pv = { k: 'amanha', ord: 2, cls: 'baixo', txt: 'Previsto para amanhã' };
    else if (p.day <= lim) c._pv = { k: 'prox', ord: 3, cls: 'baixo', txt: 'Previsto para ' + diaNome(p.day) };
    else c._pv = { k: 'depois', ord: 4, cls: 'baixo', txt: 'Previsto para ' + fmtD(M.dayStart(p.day) + 12 * 3600e3) };
    if (lk === 'falta') { c._pv.cls = 'alto'; c._pv.txt += ' · em falta no fornecedor'; }
  }
  const by = k => esp.filter(c => c._pv.k === k);
  // já chegaram hoje (entraram no estoque/produção hoje vindo de antes do material)
  const chegaramHoje = filt(m.cards, { noPeriod: true }).filter(c => (c.entrouChegou || []).some(x => dayN(x.t) === hoje));
  // histórico: pedidos cujo material chegou na janela lida e tinham previsão escrita antes de chegar
  const hist = filt(m.cards, { noPeriod: true }).filter(c => c.prevHist && c.chegada >= m.wStart);
  const noDia = hist.filter(c => c.prevHist.chegou === c.prevHist.day), antes = hist.filter(c => c.prevHist.antes), atras = hist.filter(c => c.prevHist.chegou > c.prevHist.day);
  const atrasoMed = atras.length ? median(atras.map(c => c.prevHist.atrasoDU)) : null;
  const pOk = hist.length ? (noDia.length + antes.length) / hist.length : null;
  // próximos dias úteis com previsão
  const dias = []; for (let d = hoje; dias.length < 6; d++) if (M.isBD(d) || d === hoje) dias.push(d);
  const porDia = dias.map(d => ({ d, cs: esp.filter(c => c.prevCheg && c.prevCheg.day === d) }));
  const venc = by('vencida');
  return { esp, by, hoje, amanha, chegaramHoje, hist, noDia, antes, atras, atrasoMed, pOk, porDia, venc,
    vencCol: venc.filter(c => c.logist && (c.logist.k === 'coletado' || c.logist.k === 'entregue')), vencFor: venc.filter(c => !c.logist || !['coletado', 'entregue'].includes(c.logist.k)) };
}
function previsaoMatHtml(X) {
  const pc = v => Math.round(100 * v) + '%';
  const est = n => X.pOk != null && X.hist.length >= 8 && n ? ' · pelo histórico, cerca de ' + Math.round(n * X.pOk) + ' devem chegar no dia' : '';
  const colsP = ['pedido', 'prevst', 'logist', 'etapa', 'setor', 'prazo', 'link'];
  const hojeN = X.by('hoje').length, amN = X.by('amanha').length;
  return '<h2 id="mt-prev">Previsão de chegada de material</h2><p class="note">Pedidos esperando material comprado. A data vem do que está escrito no cartão ("PREVISÃO DE CHEGADA DIA 14-12"), sempre a mais recente. O transporte vem do campo STE e do último comentário sobre fornecedor ou transportadora ("AGUARDANDO TRANSPORTADORA COLETAR", "TRANSPORTADORA COLETOU"). "Chegou" só conta quando o cartão é movido para o estoque.</p>' +
    '<div class="kpis">' + kpi('pv_chegou', 'Já chegaram hoje', X.chegaramHoje.length, 'entraram hoje em Estoque - Material chegou/separado', 'teal') +
    kpi('pv_hoje', 'Previstos para hoje', hojeN, 'ainda não chegaram' + est(hojeN), hojeN ? 'amb' : '') +
    kpi('pv_amanha', 'Previstos para amanhã', amN, diaNome(X.amanha) + est(amN), '') +
    kpi('pv_prox', 'Próximos 5 dias úteis', X.by('prox').length, 'depois de amanhã até ' + fmtD(M.dayStart(M.addBD(X.hoje, 5)) + 12 * 3600e3), '') +
    kpi('pv_venc', 'Previsão vencida', X.venc.length, X.vencCol.length + ' já coletados pela transportadora · ' + X.vencFor.length + ' sem coleta registrada', X.venc.length ? 'red' : '') +
    kpi('pv_sem', 'Sem previsão escrita', X.by('sem').length, 'comprar ou cobrar a data do fornecedor', X.by('sem').length ? 'amb' : '') + '</div>' +
    '<div class="grid2"><div class="panel"><h3>Chegadas previstas por dia</h3><table class="stack"><thead><tr><th>Dia</th><th>Pedidos</th><th>Peças (descr.)</th><th>Já coletados</th><th>Setores</th></tr></thead><tbody>' +
    '<tr data-drill="pv_venc" class="clk"><td><b>Atrasados</b> (previsão já passou)</td><td class="n">' + X.venc.length + '</td><td class="n">' + X.venc.reduce((a, c) => a + (c.qtd || 0), 0).toLocaleString('pt-BR') + '</td><td class="n">' + X.vencCol.length + '</td><td>' + esc([...new Set(X.venc.flatMap(c => c.setores))].filter(s => s !== 'ND').map(s => SECTOR_N[s]).join(', ')) + '</td></tr>' +
    X.porDia.map((r, i) => '<tr data-drill="pv_d' + i + '" class="clk"><td>' + esc(i === 0 ? 'Hoje · ' + diaNome(r.d) : diaNome(r.d)) + '</td><td class="n">' + r.cs.length + '</td><td class="n">' + r.cs.reduce((a, c) => a + (c.qtd || 0), 0).toLocaleString('pt-BR') + '</td><td class="n">' + r.cs.filter(c => c.logist && ['coletado', 'entregue'].includes(c.logist.k)).length + '</td><td>' + esc([...new Set(r.cs.flatMap(c => c.setores))].filter(s => s !== 'ND').map(s => SECTOR_N[s]).join(', ')) + '</td></tr>').join('') +
    '</tbody></table><p class="note">Clique numa linha para ver os pedidos. Peças = quantidade escrita na descrição do cartão, quando há.</p></div>' +
    '<div class="panel"><h3>As previsões costumam se cumprir?</h3>' + (X.hist.length ? '<dl class="kv"><dt>Pedidos medidos</dt><dd>' + X.hist.length + ' com previsão escrita antes de o material chegar (últimos ' + MODEL.windowDays + ' dias)</dd>' +
      '<dt>Chegou no dia previsto</dt><dd><button type="button" class="lnk" data-drill="pv_hdia">' + X.noDia.length + ' (' + pc(X.noDia.length / X.hist.length) + ')</button></dd>' +
      '<dt>Chegou antes</dt><dd><button type="button" class="lnk" data-drill="pv_hantes">' + X.antes.length + ' (' + pc(X.antes.length / X.hist.length) + ')</button></dd>' +
      '<dt>Chegou depois</dt><dd><button type="button" class="lnk" data-drill="pv_hatras">' + X.atras.length + ' (' + pc(X.atras.length / X.hist.length) + ')</button>' + (X.atrasoMed != null ? ' · atraso mediano de ' + X.atrasoMed + ' du' : '') + '</dd></dl>' +
      '<p class="note">Compara a última previsão escrita antes da chegada com o dia em que o cartão foi movido para o estoque. Se o estoque move o cartão um dia depois de receber, o atraso aparece maior do que foi.</p>' : '<p class="note">Ainda não há pedidos com previsão escrita e chegada registrada no período lido.</p>') +
    '<h3>Transporte dos que esperam material</h3><div id="hbLog"></div></div></div>' +
    '<div class="toolbar">' + csvBtn('pvTodos') + '</div>' + table('pvTodos', X.esp.slice().sort((a, b) => a._pv.ord - b._pv.ord || ((a.prevCheg || {}).day || 9e9) - ((b.prevCheg || {}).day || 9e9)), colsP, { sort: null, title: 'Esperando material', csv: true });
}
function previsaoMatBind(el, X, D) {
  const colsP = ['pedido', 'prevst', 'logist', 'etapa', 'setor', 'prazo', 'link'], colsH = ['pedido', 'prevcheg', 'chegou', 'setor', 'link'];
  Object.assign(D, { pv_chegou: ['Entraram hoje em Estoque - Material chegou/separado', X.chegaramHoje, ['pedido', 'entrouch', 'etapa', 'setor', 'prazo', 'link']], pv_hoje: ['Material previsto para hoje', X.by('hoje'), colsP], pv_amanha: ['Material previsto para amanhã', X.by('amanha'), colsP],
    pv_prox: ['Material previsto nos próximos dias', X.by('prox'), colsP], pv_venc: ['Previsão de chegada vencida', X.venc, colsP], pv_sem: ['Esperando material sem previsão escrita', X.by('sem'), colsP],
    pv_hdia: ['Chegaram no dia previsto', X.noDia, colsH], pv_hantes: ['Chegaram antes do previsto', X.antes, colsH], pv_hatras: ['Chegaram depois do previsto', X.atras, colsH] });
  X.porDia.forEach((r, i) => { D['pv_d' + i] = ['Material previsto para ' + diaNome(r.d), r.cs, colsP]; });
  const LK = ['falta', 'fornecedor', 'aguard_coleta', 'coletado', 'entregue', ''];
  const box = el.querySelector('#hbLog'); if (!box) return;
  box.innerHTML = hbars(LK.map(k => ({ key: k || 'nd', label: M.LOG_N[k], parts: [{ name: 'pedidos', v: X.esp.filter(c => (c.logist ? c.logist.k : '') === k).length, color: k === 'falta' ? 'var(--cla)' : k === 'coletado' || k === 'entregue' ? 'var(--teal)' : 'var(--amb)' }] })));
  box.querySelectorAll('[data-hb]').forEach(b => b.onclick = () => { const k = b.dataset.hb === 'nd' ? '' : b.dataset.hb; openList('Transporte: ' + M.LOG_N[k], X.esp.filter(c => (c.logist ? c.logist.k : '') === k), colsP); });
}

/* entradas na lista ESTOQUE - MATERIAL CHEGOU/SEPARADO (é o que conta como material que chegou em casa) */
function chegouLista() {
  const m = MODEL, R = perRange(), cs = filt(m.cards, { noPeriod: true });
  const ent = []; for (const c of cs) for (const x of c.entrouChegou || []) if (x.t >= R.a && x.t <= R.b) ent.push(Object.assign(Object.create(c), { _ech: x }));
  const COMPRA = new Set(['compras', 'comprado', 'aguard_chegada', 'pendencia_merc']);
  const pulou = cs.filter(c => c.chegada && c.chegada >= R.a && c.chegada <= R.b && COMPRA.has(c.chegadaDe) && !(c.entrouChegou || []).length);
  return { R, ent, pulou };
}
// movimentos do estoque: tudo o que entrou e saiu de "Material chegou/separado" e o que pulou o estoque, com hora e quem moveu
const EST_ANTES = new Set(['entrada', 'pagamento', 'pedido', 'compras', 'comprado', 'aguard_chegada', 'pendencia_merc']);
const EST_DEPOIS = new Set(['fila_producao', 'em_producao', 'embalar', 'pronto', 'pronto_cliente', 'expedicao', 'finalizado']);
const contaEst = by => { const ks = (eqAtual().contasEstoque || []).map(window.Equipe.norm); const u = window.Equipe.norm(by || ''); return !!u && ks.some(k => k && (u === k || u.includes(k))); };
function estoqueMov() {
  const m = MODEL, R = perRange(), cs = filt(m.cards, { noPeriod: true }); const rows = [];
  for (const c of cs) {
    const ms = c.moves || [];
    ms.forEach((x, i) => {
      if (x.t < R.a || x.t > R.b || x.from === x.to) return;
      let tipo = null, dur = null;
      if (x.to === 'material_chegou') tipo = 'entrou';
      else if (x.from === 'material_chegou') { tipo = 'saiu'; for (let j = i - 1; j >= 0; j--) if (ms[j].to === 'material_chegou') { dur = x.t - ms[j].t; break; } }
      else if (EST_ANTES.has(x.from) && EST_DEPOIS.has(x.to)) tipo = 'pulou';
      // regra (Ronaldo, 16/12): só o estoque tira de Material chegou; pular o estoque é sempre fora da regra
      const fora = tipo === 'pulou' || (tipo === 'saiu' && EST_DEPOIS.has(x.to) && !contaEst(x.by));
      if (tipo) rows.push(Object.assign(Object.create(c), { _mv: { tipo, t: x.t, by: x.by || 'não registrado', de: x.fromN || '', para: x.toN || '', dur, fora } }));
    });
  }
  rows.sort((a, b) => b._mv.t - a._mv.t);
  // material em casa que nunca deu entrada no estoque: aguardando produção sem passar por Material chegou
  const semEntrada = filt(m.open).filter(c => c.stage === 'fila_producao' && !(c.entrouChegou || []).length && c.chegadaDe && EST_ANTES.has(c.chegadaDe));
  return { R, rows, semEntrada };
}
const MV_N = { entrou: 'Entrou no estoque', saiu: 'Saiu do estoque', pulou: 'Pulou o estoque' };
function estoqueMovHtml(X) {
  const n = k => X.rows.filter(r => r._mv.tipo === k);
  const quem = {}; X.rows.filter(r => r._mv.fora).forEach(r => { quem[r._mv.by] = (quem[r._mv.by] || 0) + 1; });
  const quemS = {}; n('saiu').forEach(r => { quemS[r._mv.by] = (quemS[r._mv.by] || 0) + 1; });
  const lst = o => Object.entries(o).sort((a, b) => b[1] - a[1]).map(([k, v]) => '<b>' + esc(k) + '</b> ' + v).join(' · ') || '—';
  return '<h2 id="mt-mov">Movimentos do estoque ' + esc(X.R.nome) + '</h2><p class="note">Cada vez que um cartão entrou ou saiu da lista <b>ESTOQUE - MATERIAL CHEGOU/SEPARADO</b>, e cada pedido que foi das compras direto para produção sem passar por ela, com a hora e quem moveu no Trello. Saída do estoque = o material foi tirado para ser feito.</p>' +
    '<div class="kpis">' + kpi('mv_entrou', 'Entraram no estoque', n('entrou').length, X.R.nome, 'teal') + kpi('mv_saiu', 'Saíram do estoque', n('saiu').length, 'foram para produção ou outra lista') +
    kpi('mv_pulou', 'Pularam o estoque', n('pulou').length, 'das compras direto para produção', n('pulou').length ? 'red' : '') +
    kpi('mv_fora', 'Fora da regra', X.rows.filter(r => r._mv.fora).length, 'pulou o estoque ou outra pessoa tirou', X.rows.some(r => r._mv.fora) ? 'red' : '') + kpi('mv_sem', 'Aguardando produção sem entrada no estoque', X.semEntrada.length, 'agora, sem registro de chegada', X.semEntrada.length ? 'amb' : '') + '</div>' +
    '<div class="panel"><p><b>Regra:</b> o material sai do estoque para ser feito. Só as contas do estoque (' + esc((eqAtual().contasEstoque || []).join(', ') || 'nenhuma definida') + ') tiram o cartão de Material chegou para Aguardando produção. Ninguém leva das compras direto para produção.' + (pode('equipe') ? ' <a href="/configuracoes#equipe">Mudar as contas</a>' : '') + '</p><p><b>Fora da regra, por quem moveu:</b> ' + lst(quem) + '</p><p><b>Quem tirou do estoque:</b> ' + lst(quemS) + '</p></div>' +
    (X.rows.length ? table('estMov', X.rows, ['mvtipo', 'mvquando', 'mvquem', 'emp', 'pedido', 'mvde', 'mvpara', 'mvdur', 'origem', 'link'], { sort: null, csv: true, title: 'Movimentos do estoque' }) : '<p class="note">Nenhum movimento ' + esc(X.R.nome) + '.</p>');
}
function chegouListaHtml(X) {
  const emp = ['Fortune', 'RMB', 'Evolute'];
  return '<h2 id="mt-chegou">Material que chegou em casa ' + esc(X.R.nome) + '</h2><p class="note">Conta cada cartão que entrou na lista <b>ESTOQUE - MATERIAL CHEGOU/SEPARADO</b> (nos dois quadros) no período, mesmo que já tenha seguido para produção. Horário de Brasília.</p>' +
    '<div class="seg" role="group" aria-label="Período">' + PERS.map(([k, n]) => '<button type="button" data-per="' + k + '" aria-pressed="' + (PER === k) + '">' + n + '</button>').join('') + '</div>' +
    '<div class="kpis">' + kpi('ch_all', 'Entraram na lista', X.ent.length, X.R.nome, 'teal') + emp.map(e => kpi('ch_' + e, e, X.ent.filter(c => c.empresa === e).length, 'entraram ' + X.R.nome, '')).join('') +
    kpi('ch_pulou', 'Chegaram sem passar pela lista', X.pulou.length, 'saíram de compras/aguardando chegar direto para produção', X.pulou.length ? 'amb' : '') + '</div>' +
    (X.ent.length ? table('chLista', X.ent.slice().sort((a, b) => b._ech.t - a._ech.t), ['emp', 'pedido', 'entrouch', 'etapa', 'setor', 'prazo', 'link'], { sort: null, title: 'Entraram em Material chegou', csv: true }) : '<p class="note">Nenhum cartão entrou nessa lista ' + esc(X.R.nome) + '.</p>');
}
function vMaterial(el) {
  if (!EQUIPE) loadEquipe();
  const m = MODEL; const o = filt(m.open);
  const Q = { A: o.filter(c => c.fila === 'A'), B: o.filter(c => c.fila === 'B'), C: o.filter(c => c.fila === 'C'), D: o.filter(c => c.fila === 'D') };
  const cols = ['emp', 'ped', 'cli', 'origem', 'setor', 'etapa', 'evid', 'cheg', 'lib', 'falta', 'prazo', 'vend', 'link'];
  const sectors = [...new Set([...Q.A, ...Q.B].flatMap(c => c.setores))];
  const bands = [[0, 2, '0 a 2 du'], [3, 5, '3 a 5 du'], [6, 10, '6 a 10 du'], [11, 20, '11 a 20 du'], [21, 1e9, 'mais de 20 du']];
  const casaAll = [...Q.A, ...Q.B, ...Q.D, ...Q.C];
  const OG = ['estoque', 'transp', 'cliente', 'nd'];
  const casaSem = [...Q.A, ...Q.B, ...Q.D].sort((a, b) => (a.chegada || 0) - (b.chegada || 0));
  const R = perRange(); const prontos = filt(m.cards, { noPeriod: true }).filter(c => c.concl && c.concl >= R.a).sort((a, b) => b.concl - a.concl);
  const ciclos = prontos.filter(c => c.chegada).map(c => bdBetween(c.chegada, c.concl));
  const colsCasa = ['sev', 'pedido', 'origem', 'chegou', 'nacasa', 'prazo'];
  const D0 = { casaSem: ['Material na casa para fazer', casaSem, colsCasa] }; OG.forEach(k => { D0['o_' + k] = [M.ORIG_N[k] + ': na casa para fazer', casaSem.filter(c => c.origem.k === k), colsCasa]; });
  D0.prontos = ['Ficaram prontos ' + R.nome, prontos, ['pedido', 'chegou', 'pronto', 'ciclo']];
  const PV = previsaoMat(o);
  const CL = chegouLista(); const MV = estoqueMov();
  el.innerHTML = '<div class="chips" role="navigation" aria-label="Partes desta aba"><a class="chip" href="#mt-prev">Previsão de chegada</a><a class="chip" href="#mt-chegou">Chegou em casa</a><a class="chip" href="#mt-mov">Movimentos do estoque</a><a class="chip" href="#mt-casa">Na casa para fazer</a></div>' + previsaoMatHtml(PV) + chegouListaHtml(CL) + estoqueMovHtml(MV) + '<h2 id="mt-casa">Material na casa</h2><div class="dateline"><span class="note">Material na casa = o cartão passou pelo estoque (material chegou/separado) ou tem campo ou etiqueta de material recebido, e a produção ainda não começou. A data de chegada vem da movimentação do cartão no Trello; quando não há movimentação registrada, a tela diz por quê.</span></div>' +
    '<div class="kpis">' + kpi('casaSem', 'Na casa para fazer', casaSem.length, casaSem.filter(c => c.vencido).length + ' já vencidos', 'teal') + kpi('o_estoque', 'Do estoque próprio', casaSem.filter(c => c.origem.k === 'estoque').length, 'campo/etiqueta Estoque ou foi direto ao estoque', '') + kpi('o_transp', 'Chegou de fornecedor', casaSem.filter(c => c.origem.k === 'transp').length, 'passou por compras / transportadora', '') + kpi('o_cliente', 'Material do cliente', casaSem.filter(c => c.origem.k === 'cliente').length, 'campo/etiqueta Do cliente', '') + kpi('o_nd', 'Origem não registrada', casaSem.filter(c => c.origem.k === 'nd').length, 'conferir no cartão', casaSem.some(c => c.origem.k === 'nd') ? 'amb' : '') + kpi('prontos', 'Ficaram prontos', prontos.length, R.nome + (ciclos.length ? ' · mediana de ' + median(ciclos) + ' du da chegada ao pronto' : ''), 'teal') + '</div>' +
    '<h2>Material na casa para fazer (' + casaSem.length + ')</h2><p class="note">Ordenado pela chegada mais antiga. "du" = dias úteis.</p><div class="chips" id="ogChips">' + [['', 'Todas as origens']].concat(OG.map(k => [k, M.ORIG_N[k]])).map(([k, n]) => '<button type="button" data-og="' + k + '" aria-pressed="' + ((window.__og || '') === k) + '">' + esc(n) + ' (' + (k ? casaSem.filter(c => c.origem.k === k).length : casaSem.length) + ')</button>').join('') + '</div><div class="toolbar">' + csvBtn('casaSem') + '</div>' +
    table('casaSem', window.__og ? casaSem.filter(c => c.origem.k === window.__og) : casaSem, colsCasa, { sort: null, title: 'Material na casa para fazer', csv: true }) +
    '<h2>Quando chegou e quando ficou pronto</h2><p class="note">Pedidos que ficaram prontos ' + esc(R.nome) + ' (mude o período no Painel ou aqui).</p><div class="seg" role="group" aria-label="Período">' + PERS.map(([k, n]) => '<button type="button" data-per="' + k + '" aria-pressed="' + (PER === k) + '">' + n + '</button>').join('') + '</div><div class="toolbar">' + csvBtn('prontos') + '</div>' +
    table('prontos', prontos, D0.prontos[2], { sort: null, title: 'Prontos', csv: true }) +
    '<h2>Detalhe por fila</h2><p class="note">Situação atual. "Recebido" exige evidência: o cartão passou por "Estoque: material chegou", está numa lista posterior ou tem campo/etiqueta de material recebido. Criar um cartão ou comentar não conta como recebimento nem como avanço. "du" = dias úteis (segunda a sexta, sem feriados).</p><p class="note">Situação atual. "Recebido" exige evidência: o cartão passou por "Estoque: material chegou", está numa lista posterior ou tem campo/etiqueta de material recebido. Criar um cartão ou comentar não conta como recebimento nem como avanço. "du" = dias úteis (segunda a sexta, sem feriados).</p>' +
    '<div class="kpis">' + kpi('A', 'A · Pronto para produzir', Q.A.length, 'material recebido, layout ok, sem bloqueio', 'teal') + kpi('B', 'B · Recebido, falta condição', Q.B.length, 'arte, aprovação, pagamento, parcial ou bloqueio', 'amb') + kpi('C', 'C · Produção iniciada', Q.C.length, Q.C.filter(c => c.parado).length + ' parados há mais de ' + P.paradoDU + ' du', 'red') + kpi('D', 'D · Informação insuficiente', Q.D.length, 'sinais contraditórios: conferir', '') + '</div>' +
    '<div class="grid2"><div class="panel"><h3>Fila pronta para produzir por setor (A e B)</h3>' + legend([{ name: 'A · pronto', color: 'var(--teal)' }, { name: 'B · falta condição', color: 'var(--amb)' }]) + '<div id="hbSet"></div><p class="note">Um pedido com dois setores aparece nos dois (são duas operações).</p></div>' +
    '<div class="panel"><h3>Há quanto tempo esperam na etapa atual</h3><div id="hbIdade"></div><p class="note">Filas A, B, C e D. "Mais de" quando o cartão entrou na etapa antes do histórico lido.</p></div></div>' +
    ['A', 'B', 'C', 'D'].map(k => '<h2>' + { A: 'A · Material recebido, arte ok, pronto para produzir', B: 'B · Material recebido, mas falta uma condição', C: 'C · Produção iniciada e ainda não concluída', D: 'D · Informação insuficiente: conferir no cartão' }[k] + ' (' + Q[k].length + ')</h2><div class="toolbar">' + csvBtn('fila' + k) + '</div>' + table('fila' + k, Q[k], k === 'C' ? ['emp', 'ped', 'cli', 'setor', 'inicio', 'espera', 'evid', 'prazo', 'falta', 'vend', 'link'] : cols, { sort: { k: 'prazo', d: 1 } })).join('') +
    '<p class="note">Tempo desde a chegada = dias úteis entre a entrada em "material chegou" (ou primeira lista de produção) e hoje ou o início. Tempo aguardando depois de liberado = dias úteis desde a entrada em "aguardando produção". Quando o evento é anterior ao histórico lido, a data aparece como "sem data".</p>';
  $('#hbSet').innerHTML = hbars(sectors.map(s => ({ key: s, label: SECTOR_N[s], parts: [{ name: 'A', v: Q.A.filter(c => c.setores.includes(s)).length, color: 'var(--teal)' }, { name: 'B', v: Q.B.filter(c => c.setores.includes(s)).length, color: 'var(--amb)' }] })).sort((a, b) => (b.parts[0].v + b.parts[1].v) - (a.parts[0].v + a.parts[1].v)));
  $('#hbSet').querySelectorAll('[data-hb]').forEach(b => b.onclick = () => openList('Fila A+B · ' + SECTOR_N[b.dataset.hb], [...Q.A, ...Q.B].filter(c => c.setores.includes(b.dataset.hb)), cols));
  $('#hbIdade').innerHTML = hbars(bands.map(([a, b, l]) => { const cs = casaAll.filter(c => c.esperaDU >= a && c.esperaDU <= b); return { key: l, label: l, parts: [{ name: 'vencidos', v: cs.filter(c => c.vencido).length, color: 'var(--cla)' }, { name: 'outros', v: cs.filter(c => !c.vencido).length, color: 'var(--teal)' }] }; }));
  $('#hbIdade').querySelectorAll('[data-hb]').forEach(b => b.onclick = () => { const bd = bands.find(x => x[2] === b.dataset.hb); openList('Esperando ' + bd[2], casaAll.filter(c => c.esperaDU >= bd[0] && c.esperaDU <= bd[1]), cols); });
  el.querySelectorAll('[data-og]').forEach(b => b.onclick = () => { window.__og = b.dataset.og; render(); });
  el.querySelectorAll('[data-per]').forEach(b => b.onclick = () => { PER = b.dataset.per; LS.set('painel.per', PER); render(); });
  previsaoMatBind(el, PV, D0);
  const colsCh = ['emp', 'pedido', 'entrouch', 'etapa', 'setor', 'prazo', 'link'];
  Object.assign(D0, { ch_all: ['Entraram em Material chegou ' + CL.R.nome, CL.ent, colsCh], ch_pulou: ['Chegaram sem passar por Material chegou ' + CL.R.nome, CL.pulou, ['emp', 'pedido', 'pulou', 'etapa', 'setor', 'link']] });
  ['Fortune', 'RMB', 'Evolute'].forEach(e => { D0['ch_' + e] = ['Entraram em Material chegou · ' + e, CL.ent.filter(c => c.empresa === e), colsCh]; });
  el.querySelectorAll('a.chip[href^="#mt-"]').forEach(a => a.onclick = ev => { ev.preventDefault(); const t = el.querySelector(a.getAttribute('href')); if (t) t.scrollIntoView({ behavior: 'smooth', block: 'start' }); });
  { const mc = ['mvtipo', 'mvquando', 'mvquem', 'pedido', 'mvde', 'mvpara', 'mvdur', 'link']; ['entrou', 'saiu', 'pulou'].forEach(k => { D0['mv_' + k] = [MV_N[k] + ' ' + MV.R.nome, MV.rows.filter(r => r._mv.tipo === k), mc]; }); D0.mv_fora = ['Fora da regra ' + MV.R.nome, MV.rows.filter(r => r._mv.fora), mc]; D0.mv_sem = ['Aguardando produção sem entrada no estoque', MV.semEntrada, ['emp', 'pedido', 'pulou', 'origem', 'etapa', 'link']]; }
  bindDrill(el, Object.assign(D0, { A: ['Fila A', Q.A, cols], B: ['Fila B', Q.B, cols], C: ['Fila C', Q.C], D: ['Fila D', Q.D, cols] }));
}

/* ---------------- produção por turno ---------------- */
// Cada passagem pela lista "Em produção" vira um registro: entrada = início, saída = fim. Horário de Brasília.
function turnosDados() {
  const m = MODEL, R = perRange(); const cs = filt(m.cards, { noPeriod: true });
  const st = []; for (const c of cs) for (const p of c.producoes || []) st.push(Object.assign(Object.create(c), { _st: p }));
  const ini = st.filter(x => x._st.ini >= R.a && x._st.ini <= R.b);
  const fins = st.filter(x => x._st.fim && x._st.fim >= R.a && x._st.fim <= R.b);
  // movimentos em lote: 4 ou mais cartões movidos para "Em produção" pela mesma pessoa em até 3 minutos
  const lote = new Set(); const srt = ini.slice().sort((a, b) => a._st.ini - b._st.ini);
  for (let i = 0; i < srt.length; i++) { const g = srt.filter(y => y._st.porIni === srt[i]._st.porIni && y._st.ini >= srt[i]._st.ini && y._st.ini - srt[i]._st.ini <= 180e3); if (g.length >= 4) g.forEach(y => lote.add(y)); }
  // concluídos no período que não passaram por "Em produção" (sem horário de início)
  const semIni = cs.filter(c => c.concl && c.concl >= R.a && c.concl <= R.b && !(c.producoes || []).length);
  return { R, st, ini, fins, lote, semIni };
}
/* ---------------- tempo entre etapas (mudanças de lista) ---------------- */
let ETP_SEL = 'todas';
function vEtapas(el) {
  const R = perRange(); const cs = filt(MODEL.cards, { noPeriod: true });
  const all = []; for (const c of cs) for (const e of M.etapasOf(c)) all.push(Object.assign(Object.create(c), { _et: e }));
  const saiu = all.filter(x => x._et.fim && x._et.fim >= R.a && x._et.fim <= R.b);
  const agora = all.filter(x => !x._et.fim && x.open && x.stage === x._et.st);
  const ut = x => M.horasUteis(x._et.ini, x._et.fim || MODEL.now);
  const avg = a => a.length ? a.reduce((s, v) => s + v, 0) / a.length : null;
  const cards = M.ETAPAS_T.map(st => { const s = saiu.filter(x => x._et.st === st), a = agora.filter(x => x._et.st === st); const hs = s.map(ut).sort((p, q) => p - q);
    const para = {}; s.forEach(x => { const k = (STAGES[x._et.para] || {}).n || '?'; para[k] = (para[k] || 0) + 1; });
    return { st, s, a, med: hs.length ? median(hs) : null, media: avg(hs), p90: hs.length ? hs[Math.min(hs.length - 1, Math.floor(hs.length * 0.9))] : null, aMed: a.length ? median(a.map(ut)) : null, para }; });
  // caminho completo: do material chegar até começar a produzir e até sair da produção (por pedido, no período)
  const cad = []; for (const c of cs) { const es = M.etapasOf(c); const ch = es.find(e => e.st === 'material_chegou'); if (!ch) continue; const pr = es.find(e => e.st === 'em_producao' && e.ini >= ch.ini); if (pr && pr.ini >= R.a && pr.ini <= R.b) cad.push({ c, h: M.horasUteis(ch.ini, pr.ini), hp: pr.fim ? M.horasUteis(ch.ini, pr.fim) : null }); }
  const sel = ETP_SEL === 'todas' ? saiu.concat(agora) : saiu.concat(agora).filter(x => x._et.st === ETP_SEL);
  TABLES.etapas = { rows: sel, colKeys: ['emp', 'ped', 'cli', 'setor', 'etst', 'etini', 'etfim', 'etdur', 'etutil', 'link'], csvCols: ['emp', 'ped', 'cli', 'setor', 'etst', 'etini', 'etfim', 'etpara', 'etdur', 'etutil', 'link'], title: 'Tempo entre etapas' };
  const D = {};
  el.innerHTML = '<div class="dateline"><span class="note">Quanto tempo os pedidos ficam em cada lista, pela data e hora exata em que o cartão foi movido no Trello. Horas úteis = 7h às 18h em dias úteis (Brasília); tempo corrido conta noites e fins de semana. Período (' + esc(R.nome) + ') = pedidos que saíram da etapa no período; "agora" = os que ainda estão lá.</span>' + perSeg() + '</div>' +
    '<div class="etp-grid">' + cards.map((k, i) => { D['s' + i] = [ETP_N[k.st] + ': saíram ' + R.nome, k.s, null]; D['a' + i] = [ETP_N[k.st] + ': ainda na etapa', k.a, null];
      return '<section class="panel etp"><h3>' + esc(ETP_N[k.st]) + '</h3><div class="etp-v">' + hUt(k.med) + '</div><p class="note">mediana em horas úteis' + (k.media != null ? ' · média ' + hUt(k.media) : '') + (k.p90 != null && k.s.length >= 5 ? ' · 9 em cada 10 até ' + hUt(k.p90) : '') + '</p>' +
        '<p><a href="#" data-drill="s' + i + '"><b>' + k.s.length + '</b> saíram ' + esc(R.nome) + '</a> · <a href="#" data-drill="a' + i + '"><b>' + k.a.length + '</b> ainda na etapa</a>' + (k.aMed != null ? ' (há ' + hUt(k.aMed) + ', mediana)' : '') + '</p>' +
        (Object.keys(k.para).length ? '<p class="note">Foram para: ' + Object.entries(k.para).sort((a, b) => b[1] - a[1]).map(([n, v]) => esc(n) + ' ' + v).join(' · ') + '</p>' : '') + '</section>'; }).join('') + '</div>' +
    (cad.length ? '<div class="panel" style="margin-top:14px"><h3>Do material chegar até a produção</h3><p>Dos <b>' + cad.length + '</b> pedidos que começaram a produção ' + esc(R.nome) + ' depois de passar por Material chegou: mediana de <b>' + hUt(median(cad.map(x => x.h))) + '</b> do material chegar até entrar em produção' + (cad.some(x => x.hp != null) ? ', e <b>' + hUt(median(cad.filter(x => x.hp != null).map(x => x.hp))) + '</b> até sair da produção' : '') + '.</p></div>' : '') +
    '<h2 style="margin-top:18px">Pedido por pedido</h2><div class="toolbar"><div class="seg" role="group" aria-label="Etapa">' + [['todas', 'Todas']].concat(M.ETAPAS_T.map(s => [s, ETP_N[s]])).map(([k, n]) => '<button type="button" data-etp="' + k + '" aria-pressed="' + (ETP_SEL === k) + '">' + esc(n) + '</button>').join('') + '</div>' + csvBtn('etapas', 'Exportar (CSV)') + '</div>' +
    table('etapas', sel, TABLES.etapas.colKeys) +
    '<p class="note" style="margin-top:10px">Só entram as passagens com a entrada registrada no histórico lido (' + MODEL.windowDays + ' dias). Cartão criado direto numa lista, sem mudança, não tem hora de entrada.</p>';
  el.querySelectorAll('[data-per]').forEach(b => b.onclick = () => { PER = b.dataset.per; LS.set('painel.per', PER); render(); });
  el.querySelectorAll('[data-etp]').forEach(b => b.onclick = () => { ETP_SEL = b.dataset.etp; render(); });
  bindDrill(el, Object.fromEntries(Object.entries(D).map(([k, v]) => [k, [v[0], v[1], ['emp', 'ped', 'cli', 'etst', 'etini', 'etfim', 'etdur', 'etutil', 'link']]])));
}
// quem comentou PRODUÇÃO: e ainda não comentou FEITO: (pedidos abertos)
function emProducaoHtml() {
  const eq = eqAtual(); const L = [];
  for (const c of filt(MODEL.cards, { noPeriod: true })) if (c.open) for (const s of window.Equipe.emProducaoDe(eq, c)) L.push({ c, s });
  L.sort((a, b) => a.s.t - b.s.t);
  return '<h2>Em produção agora (' + L.length + ')</h2>' + (L.length ? '<div class="scroll"><table><thead><tr><th>Pedido</th><th>Quem</th><th>Começou</th><th>Há</th><th>Comentário</th></tr></thead><tbody>' + L.map(({ c, s }) => '<tr><td>' + esc(pedidoTxt(c)) + '</td><td>' + esc(s.pessoas.join(', ')) + '</td><td>' + esc(fmtDT(s.t)) + '</td><td class="n">' + esc(durTxt(MODEL.now - s.t)) + '</td><td><span class="note">"' + esc(s.txt.slice(0, 100)) + '"</span></td></tr>').join('') + '</tbody></table></div>' : '<p class="note">Ninguém com PRODUÇÃO: aberto. Quando o operador pegar um pedido e comentar "PRODUÇÃO: NOME - QTD PRODUTO - TÉCNICA", ele aparece aqui até comentar FEITO:.</p>');
}
function vTurnos(el) {
  const T = turnosDados(), R = T.R; const TN = M.TURNO_N, TK = ['manha', 'tarde', 'fora'];
  const hr = x => M.hourBR(x), hTxt = h => h == null ? '—' : String(Math.floor(h)).padStart(2, '0') + 'h' + String(Math.round((h % 1) * 60)).padStart(2, '0');
  const fechados = T.ini.filter(x => x._st.fim), dur = x => x._st.fim - x._st.ini;
  const rows = TK.map(k => { const a = T.ini.filter(x => M.turnoOf(x._st.ini) === k), f = a.filter(x => x._st.fim);
    const mesmo = f.filter(x => dayN(x._st.fim) === dayN(x._st.ini)), mt = f.filter(x => dayN(x._st.fim) === dayN(x._st.ini) && M.turnoOf(x._st.fim) === k);
    return { k, n: a.length, f: f.length, med: f.length ? median(f.map(dur)) : null, medMesmo: mesmo.length ? median(mesmo.map(dur)) : null, mesmo: mesmo.length, mt: mt.length, aberto: a.length - f.length, concl: T.fins.filter(x => M.turnoOf(x._st.fim) === k).length, cs: a }; });
  const horas = []; for (let h = 6; h <= 20; h++) horas.push(h);
  const hIni = horas.map(h => T.ini.filter(x => Math.floor(hr(x._st.ini)) === h).length), hFim = horas.map(h => T.fins.filter(x => Math.floor(hr(x._st.fim)) === h).length);
  const primeiro = {}; for (const x of T.ini) { const d = dayN(x._st.ini); if (!primeiro[d] || x._st.ini < primeiro[d]) primeiro[d] = x._st.ini; }
  const prim = Object.values(primeiro).map(hr);
  const sectors = [...new Set(T.ini.flatMap(x => x.setores))];
  const rowsS = sectors.map(s => { const a = T.ini.filter(x => x.setores.includes(s)), f = a.filter(x => x._st.fim); return { s, n: a.length, man: a.filter(x => M.turnoOf(x._st.ini) === 'manha').length, tar: a.filter(x => M.turnoOf(x._st.ini) === 'tarde').length, hMed: a.length ? median(a.map(x => hr(x._st.ini))) : null, med: f.length ? median(f.map(dur)) : null, cs: a }; }).sort((a, b) => b.n - a.n);
  const RG = registrosTodos(), rgP = RG.filter(x => x._rg.t >= R.a && x._rg.t <= R.b && filt([x], { noPeriod: true }).length);
  const pess = {}; for (const x of rgP) for (const pp of x._rg.pessoas) { const q = (pess[pp.nome] = pess[pp.nome] || { nm: pp.nome, n: 0, ped: new Set(), qtd: 0, op: 0, aj: 0, tec: {}, cs: [] }); q.n++; q.ped.add(x.id); q.qtd += x._rg.qtd; q[pp.papel === 'ajudante' ? 'aj' : 'op']++; q.cs.push(x); for (const t of x._rg.tec) q.tec[t] = (q.tec[t] || 0) + x._rg.qtd; }
  const tecTot = {}; for (const x of rgP) for (const t of (x._rg.tec.length ? x._rg.tec : ['ND'])) tecTot[t] = (tecTot[t] || 0) + x._rg.qtd;
  const colsR = ['rgt', 'pedido', 'rgquem', 'rgqtd', 'rgtec', 'rgdur', 'rgtxt', 'link'];
  const comOp = T.ini.filter(x => (x._rgs || []).length).length;
  const td = (v, cls) => '<td class="' + (cls || 'n') + '">' + esc(v == null ? '—' : v) + '</td>';
  const colsT = ['pedido', 'stini', 'stfim', 'stdur', 'oper', 'setor', 'link'];
  el.innerHTML = '<h2>Produção por turno</h2><p class="note">Início = hora em que o cartão foi movido para "Em produção". Fim = hora em que saiu de lá (para pronto, embalar etc.). Horário de Brasília. É a hora do clique no Trello: se a equipe move o cartão depois de começar ou de terminar, o tempo fica diferente do real.</p>' +
    '<div class="seg" role="group" aria-label="Período">' + PERS.map(([k, n]) => '<button type="button" data-per="' + k + '" aria-pressed="' + (PER === k) + '">' + n + '</button>').join('') + '</div>' +
    '<div class="kpis">' + kpi('t_ini', 'Pedidos iniciados ' + R.nome, T.ini.length, fechados.length + ' já saíram de produção', 'teal') +
    rows.slice(0, 2).map(r => kpi('t_' + r.k, r.k === 'manha' ? 'Começaram de manhã' : 'Começaram à tarde', r.n, r.f ? 'tempo mediano ' + durTxt(r.med) + ' · ' + r.mesmo + (r.mesmo === 1 ? ' terminou' : ' terminaram') + ' no mesmo dia' : 'nenhum terminou ainda', '')).join('') +
    kpi('t_prim', 'Primeiro início do dia', prim.length ? hTxt(median(prim)) : '—', prim.length ? 'mediana de ' + prim.length + ' dia(s) · mais cedo ' + hTxt(Math.min(...prim)) + ', mais tarde ' + hTxt(Math.max(...prim)) : 'sem inícios no período', '') +
    kpi('t_sem', 'Concluídos sem passar por "Em produção"', T.semIni.length, 'sem hora de início: o cartão pulou a lista', T.semIni.length ? 'amb' : '') + '</div>' +
    (T.lote.size ? '<div class="banner">' + T.lote.size + ' dos ' + T.ini.length + ' inícios foram movidos em lote (4 ou mais cartões pela mesma pessoa em até 3 minutos). Nesses, a hora mostra quando o cartão foi atualizado, não quando a produção começou.</div>' : '') +
    '<div class="grid2"><div class="panel"><h3>A que horas os pedidos começam e terminam</h3>' + legend([{ name: 'Entraram em produção', color: PAL[0] }, { name: 'Saíram de produção', color: PAL[1] }]) + '<div class="fig" id="figHora"></div><p class="note">Por hora cheia (8 = das 8h00 às 8h59). Clique numa barra para ver os pedidos.</p></div>' +
    '<div class="panel"><h3>Manhã x tarde</h3><div class="scroll"><table class="stack"><thead><tr><th>Começou</th><th>Pedidos</th><th>Já saíram</th><th>Tempo mediano em produção</th><th>Mediano dos que terminaram no mesmo dia</th><th>Terminaram no mesmo turno</th><th>Ainda em produção</th><th>Saíram de produção nesse turno</th></tr></thead><tbody>' +
    rows.map(r => '<tr data-drill="t_' + r.k + '" class="clk"><td>' + esc(TN[r.k]) + '</td>' + td(r.n) + td(r.f) + td(r.med != null ? durTxt(r.med) : null) + td(r.medMesmo != null ? durTxt(r.medMesmo) : null) + td(r.f ? r.mt + ' (' + Math.round(100 * r.mt / r.f) + '%)' : null) + td(r.aberto) + td(r.concl) + '</tr>').join('') +
    '</tbody></table></div><p class="note">Tempo em produção = do início ao fim, em horas corridas (inclui almoço, noite e fim de semana quando o pedido passa de um dia para outro). Por isso a coluna "mesmo dia" mostra o tempo dos pedidos feitos dentro do dia.</p></div></div>' +
    '<h3>Por setor</h3><div class="scroll"><table class="stack"><thead><tr><th>Setor</th><th>Iniciados</th><th>Manhã</th><th>Tarde</th><th>Hora mediana de início</th><th>Tempo mediano em produção</th></tr></thead><tbody>' +
    rowsS.map(r => '<tr data-drill="ts_' + esc(r.s) + '" class="clk"><td>' + esc(SECTOR_N[r.s]) + '</td>' + td(r.n) + td(r.man) + td(r.tar) + td(hTxt(r.hMed)) + td(r.med != null ? durTxt(r.med) : null) + '</tr>').join('') + '</tbody></table></div>' +
    emProducaoHtml() +
    '<h2>O que cada pessoa fez ' + esc(R.nome) + '</h2><p class="note">Vem dos comentários. Ao pegar o pedido: <b>PRODUÇÃO: NOME E NOME - QUANTIDADE PRODUTO - TÉCNICA</b>. Ao terminar: <b>FEITO:</b> na mesma forma (ex.: "FEITO: GUILHERME E DAVI - 300 ECOBAGS - SILK 1 COR"). O tempo de produção vai do PRODUÇÃO: ao FEITO: das mesmas pessoas; FEITO: sem PRODUÇÃO: conta, mas sem tempo. A quantidade conta inteira para cada pessoa da linha. Quem está na lista de ajudantes, ou vem depois da palavra AJUDANTE, conta como ajudante.</p>' +
    (Object.keys(pess).length ? '<div class="kpis">' + kpi('rg_all', 'Registros de produção', rgP.length, rgP.reduce((a, x) => a + x._rg.qtd, 0).toLocaleString('pt-BR') + ' peças em ' + new Set(rgP.map(x => x.id)).size + ' pedidos', 'teal') + Object.entries(tecTot).sort((a, b) => b[1] - a[1]).slice(0, 4).map(([t, v]) => kpi('rg_t_' + t, SECTOR_N[t] || t, v.toLocaleString('pt-BR'), 'peças registradas', '')).join('') + '</div>' +
      '<div class="scroll"><table class="stack"><thead><tr><th>Pessoa</th><th>Registros</th><th>Pedidos</th><th>Peças</th><th>Como operador</th><th>Como ajudante</th><th>Por técnica (peças)</th></tr></thead><tbody>' +
      Object.values(pess).sort((a, b) => b.qtd - a.qtd).map(p => '<tr data-drill="tp_' + esc(p.nm) + '" class="clk"><td><b>' + esc(p.nm) + '</b></td>' + td(p.n) + td(p.ped.size) + td(p.qtd.toLocaleString('pt-BR')) + td(p.op) + td(p.aj) + '<td>' + esc(Object.entries(p.tec).sort((a, b) => b[1] - a[1]).map(([t, v]) => SECTOR_N[t] + ' ' + v.toLocaleString('pt-BR')).join(' · ') || '—') + '</td></tr>').join('') + '</tbody></table></div>' +
      '<p class="note">' + comOp + ' de ' + T.ini.length + ' pedidos que entraram em produção no período têm registro "FEITO:".</p><div class="toolbar">' + csvBtn('registros') + '</div>' + table('registros', rgP.slice().sort((a, b) => b._rg.t - a._rg.t), colsR, { sort: null, title: 'Registros de produção', csv: true })
      : '<p class="note">Nenhum comentário "FEITO:" ' + esc(R.nome) + '. Quando a equipe comentar o que fez, esta parte mostra pedidos, peças e técnica por pessoa.</p>') +
    '<h3>Pedidos iniciados ' + esc(R.nome) + '</h3><div class="toolbar">' + csvBtn('turnos') + '</div>' + table('turnos', T.ini.slice().sort((a, b) => b._st.ini - a._st.ini), colsT, { sort: null, title: 'Iniciados', csv: true });
  barSvg($('#figHora'), horas.map(h => h + 'h'), [{ name: 'Entraram', vals: hIni, color: PAL[0] }, { name: 'Saíram', vals: hFim, color: PAL[1] }], { label: 'Inícios e fins por hora', onClick: (i, j) => openList((j ? 'Saíram de produção' : 'Entraram em produção') + ' entre ' + horas[i] + 'h e ' + horas[i] + 'h59', (j ? T.fins.filter(x => Math.floor(hr(x._st.fim)) === horas[i]) : T.ini.filter(x => Math.floor(hr(x._st.ini)) === horas[i])), colsT) });
  el.querySelectorAll('[data-per]').forEach(b => b.onclick = () => { PER = b.dataset.per; LS.set('painel.per', PER); render(); });
  const D = { t_ini: ['Iniciados ' + R.nome, T.ini, colsT], t_sem: ['Concluídos sem passar por "Em produção"', T.semIni, ['pedido', 'pronto', 'setor', 'link']], t_prim: ['Iniciados ' + R.nome, T.ini, colsT] };
  rows.forEach(r => { D['t_' + r.k] = ['Começaram · ' + TN[r.k], r.cs, colsT]; });
  rowsS.forEach(r => { D['ts_' + r.s] = ['Iniciados · ' + SECTOR_N[r.s], r.cs, colsT]; });
  Object.values(pess).forEach(p => { D['tp_' + p.nm] = ['O que ' + p.nm + ' fez ' + R.nome, p.cs, colsR]; });
  D.rg_all = ['Registros de produção ' + R.nome, rgP, colsR]; Object.keys(tecTot).forEach(t => { D['rg_t_' + t] = ['Registros · ' + (SECTOR_N[t] || t), rgP.filter(x => (x._rg.tec.length ? x._rg.tec : ['ND']).includes(t)), colsR]; });
  bindDrill(el, D);
}

/* ---------------- ranking da equipe ---------------- */
// Medir para reconhecer: pontos vêm dos comentários "FEITO:" (quem fez, quanto, técnica), do tempo na lista Em produção,
// do prazo do cartão e dos comentários "RETRABALHO:"/cartão reaberto (qualidade).
let RK_PAPEL = 'operador';
const RK_PTS = { pedido: 10, pecas50: 1, prazo: 5, mesmoDia: 3, retrab: 15 };
function rankingDados(R) {
  const eq = eqAtual(), now = MODEL.now; const RG = registrosTodos();
  const inR = t => t >= R.a && t <= R.b;
  const P = new Map();
  const get = nm => { if (!P.has(nm)) P.set(nm, { nome: nm, op: 0, aj: 0, ped: new Map(), pecas: 0, tempos: [], prazoOk: 0, prazoN: 0, mesmoDia: 0, retrab: [], tec: new Set(), dias: new Set(), regs: [] }); return P.get(nm); };
  for (const x of RG) {
    if (!inR(x._rg.t) || !filt([x], { noPeriod: true }).length) continue;
    for (const pp of x._rg.pessoas) {
      const s = get(pp.nome); s[pp.papel === 'ajudante' ? 'aj' : 'op']++; s.pecas += x._rg.qtd; s.regs.push(x);
      x._rg.tec.forEach(t => s.tec.add(t)); s.dias.add(dayN(x._rg.t));
      if (!s.ped.has(x.id)) s.ped.set(x.id, Object.getPrototypeOf(x));
    }
  }
  for (const s of P.values()) for (const c of s.ped.values()) {
    const myT = s.regs.filter(r => r.id === c.id).map(r => r._rg.t);
    const st = (c.producoes || []).find(p => myT.some(t => p.ini <= t + 2 * 36e5 && (p.fim || now) >= t - 2 * 36e5));
    if (st && st.fim) { s.tempos.push(st.fim - st.ini); if (dayN(st.fim) === dayN(st.ini)) s.mesmoDia++; }
    if (c.concl && c.dueDay != null) { s.prazoN++; if (dayN(c.concl) <= c.dueDay) s.prazoOk++; }
    for (const r of window.Equipe.retrabalhosDe(eq, c, c._rgs)) if (inR(r.t) && r.pessoas.includes(s.nome)) s.retrab.push(Object.assign(Object.create(c), { _rt: r }));
    if (c.reaberto && c.retornos && c.retornos.some(m => inR(m.t) && m.t > Math.min(...myT))) s.retrab.push(Object.assign(Object.create(c), { _rt: { t: c.retornos[c.retornos.length - 1].t, txt: 'Pedido voltou para produção depois de pronto', fonte: 'cartão reaberto', pessoas: [s.nome] } }));
  }
  const lista = [...P.values()].map(s => {
    const n = s.ped.size;
    s.papel = s.op >= s.aj ? 'operador' : 'ajudante';
    s.med = s.tempos.length ? median(s.tempos) : null;
    s.qual = n ? Math.max(0, Math.round(100 * (1 - s.retrab.length / n))) : null;
    s.pont = s.prazoN ? Math.round(100 * s.prazoOk / s.prazoN) : null;
    s.pts = Math.max(0, n * RK_PTS.pedido + Math.floor(s.pecas / 50) * RK_PTS.pecas50 + s.prazoOk * RK_PTS.prazo + s.mesmoDia * RK_PTS.mesmoDia - s.retrab.length * RK_PTS.retrab);
    return s;
  });
  return lista;
}
function rkBadges(s, grupo) {
  const b = []; const top = (f, ok) => ok && grupo.every(o => o === s || f(o) <= f(s));
  if (top(o => o.pecas, s.pecas > 0)) b.push(['🔥', 'Máquina de produção', 'mais peças no período']);
  if (s.med != null && s.tempos.length >= 3 && grupo.every(o => o === s || o.med == null || o.tempos.length < 3 || o.med >= s.med)) b.push(['⚡', 'Relâmpago', 'menor tempo mediano em produção']);
  if (s.ped.size >= 3 && !s.retrab.length) b.push(['🎯', 'Zero retrabalho', 'nenhum retrabalho no período']);
  if (s.prazoN >= 3 && s.pont >= 90) b.push(['⏰', 'Pontual', s.pont + '% dos pedidos prontos no prazo']);
  if (s.tec.size >= 3) b.push(['🧰', 'Multitécnica', s.tec.size + ' técnicas diferentes']);
  if (s.dias.size >= 4) b.push(['📅', 'Sempre presente', 'registrou produção em ' + s.dias.size + ' dias']);
  if (s.subiu) b.push(['🚀', 'Em alta', 'mais pontos que no período anterior']);
  return b;
}
const rkCor = nm => { let h = 0; for (const ch of nm) h = (h * 31 + ch.charCodeAt(0)) % 360; return 'hsl(' + h + ' 62% 46%)'; };
const rkAv = (nm, big) => '<span class="rk-av' + (big ? ' big' : '') + '" style="background:' + rkCor(nm) + '">' + esc(nm.split(/\s+/).map(w => w[0]).join('').slice(0, 2).toUpperCase()) + '</span>';
function vRanking(el) {
  const R = perRange(), PV = perPrev();
  const todos = rankingDados(R); const ant = rankingDados({ a: PV.a, b: PV.b });
  for (const s of todos) { const o = ant.find(a => a.nome === s.nome); s.ptsAnt = o ? o.pts : 0; s.subiu = o && s.pts > o.pts; }
  const grupo = todos.filter(s => s.papel === RK_PAPEL).sort((a, b) => b.pts - a.pts || b.pecas - a.pecas);
  const maxPts = Math.max(1, ...grupo.map(s => s.pts));
  const medal = ['🥇', '🥈', '🥉'];
  const stat = (ic, v, l) => '<span class="rk-st" title="' + esc(l) + '">' + ic + ' <b>' + esc(v) + '</b> <small>' + esc(l) + '</small></span>';
  const podio = grupo.slice(0, 3);
  const ordem = [1, 0, 2].filter(i => podio[i]);
  el.innerHTML = '<div class="rk-head"><div><h2>🏆 Ranking da equipe</h2><p class="note">Para reconhecer quem faz acontecer. Os pontos vêm do que a própria equipe registra no Trello: comentários <b>FEITO:</b> (quem fez, quanto e a técnica), os campos <b>Operador</b> e <b>Ajudante</b> e os membros do cartão, o horário em "Em produção", o prazo do pedido e os comentários <b>RETRABALHO:</b>.</p></div>' +
    '<div class="rk-ctl"><div class="seg" role="group" aria-label="Quem">' + [['operador', '👷 Operadores'], ['ajudante', '🤝 Ajudantes']].map(([k, n]) => '<button type="button" data-rkp="' + k + '" aria-pressed="' + (RK_PAPEL === k) + '">' + n + '</button>').join('') + '</div>' +
    '<div class="seg" role="group" aria-label="Período">' + PERS.map(([k, n]) => '<button type="button" data-per="' + k + '" aria-pressed="' + (PER === k) + '">' + n + '</button>').join('') + '</div></div></div>' +
    (!grupo.length ? '<div class="rk-vazio"><div class="rk-big">🏁</div><h3>A corrida ainda não começou ' + esc(R.nome) + '</h3><p>Nenhum comentário <b>FEITO:</b> de ' + (RK_PAPEL === 'operador' ? 'operadores' : 'ajudantes') + ' no período. É só a equipe comentar no cartão o que fez:</p><pre>FEITO: GUILHERME E DAVI - 300 ECOBAGS - SILK 1 COR</pre><p class="note">Troque o período para Semana ou Mês para ver mais registros.</p></div>' :
    '<div class="rk-podio">' + ordem.map(i => { const s = podio[i]; return '<div class="rk-pd p' + (i + 1) + '" data-rk="' + esc(s.nome) + '" role="button" tabindex="0"><div class="rk-medal">' + medal[i] + '</div>' + rkAv(s.nome, true) + '<div class="rk-nm">' + esc(s.nome) + '</div><div class="rk-pts"><b data-cnt="' + s.pts + '">' + s.pts + '</b> pts</div><div class="rk-bdg">' + rkBadges(s, grupo).map(b => '<span title="' + esc(b[1] + ': ' + b[2]) + '">' + b[0] + '</span>').join('') + '</div><div class="rk-step">' + (i + 1) + 'º</div></div>'; }).join('') + '</div>' +
    '<ol class="rk-lista">' + grupo.map((s, i) => { const bd = rkBadges(s, grupo); const dv = s.pts - s.ptsAnt; return '<li data-rk="' + esc(s.nome) + '" role="button" tabindex="0" style="--d:' + (i * 60) + 'ms"><span class="rk-pos">' + (i < 3 ? medal[i] : (i + 1) + 'º') + '</span>' + rkAv(s.nome) +
      '<div class="rk-main"><div class="rk-l1"><b>' + esc(s.nome) + '</b><span class="rk-ptsm">' + s.pts + ' pts</span><span class="rk-dv ' + (dv > 0 ? 'up' : dv < 0 ? 'dn' : '') + '" title="vs ' + esc(PV.nome) + '">' + (dv > 0 ? '▲ +' + dv : dv < 0 ? '▼ ' + dv : '= ') + '</span></div>' +
      '<div class="rk-bar"><i style="width:' + (100 * s.pts / maxPts).toFixed(1) + '%;background:' + rkCor(s.nome) + '"></i></div>' +
      '<div class="rk-sts">' + stat('📦', s.ped.size, s.ped.size === 1 ? 'pedido' : 'pedidos') + stat('🧮', s.pecas.toLocaleString('pt-BR'), 'peças') + stat('⏱️', s.med != null ? durTxt(s.med) : '—', 'tempo mediano') + stat('⏰', s.pont != null ? s.pont + '%' : '—', 'no prazo') + stat('✨', s.qual != null ? s.qual + '%' : '—', 'sem retrabalho') + stat('🧰', s.tec.size, s.tec.size === 1 ? 'técnica' : 'técnicas') + '</div>' +
      (bd.length ? '<div class="rk-bdgs">' + bd.map(b => '<span class="rk-b" title="' + esc(b[2]) + '">' + b[0] + ' ' + esc(b[1]) + '</span>').join('') + '</div>' : '') + '</div></li>'; }).join('') + '</ol>') +
    '<details class="panel rk-regras"><summary><b>Como os pontos são calculados</b></summary><ul class="prose">' +
    '<li><b>+' + RK_PTS.pedido + '</b> por pedido da pessoa no período: comentário FEITO:, campo Operador/Ajudante ou membro do cartão. A mesma pessoa conta uma vez só por pedido; as peças vêm do FEITO: e, sem ele, da descrição do cartão.</li><li><b>+' + RK_PTS.pecas50 + '</b> a cada 50 peças registradas</li>' +
    '<li><b>+' + RK_PTS.prazo + '</b> por pedido com a produção pronta (foi para Aguardando embalar) até o dia do prazo</li><li><b>+' + RK_PTS.mesmoDia + '</b> por pedido que entrou e saiu de "Em produção" no mesmo dia</li>' +
    '<li><b>−' + RK_PTS.retrab + '</b> por retrabalho: comentário <code>RETRABALHO: NOME - QTD - MOTIVO</code> (também vale REFAZER ou DEFEITO), ou pedido que voltou para produção depois de pronto. Sem nome no comentário, conta para quem registrou FEITO: naquele pedido.</li>' +
    '<li>Operador ou ajudante: pelo que a pessoa mais fez no período (quem está na lista de ajudantes, ou vem depois de AJUDANTE no comentário, conta como ajudante).</li>' +
    '<li>Rapidez aparece como medalha ⚡ e não soma pontos, porque cada técnica tem um tempo natural diferente.</li>' +
    '<li>Os números dependem do registro: quem não comenta FEITO: não aparece. O ranking é para reconhecer e motivar, não para punir.</li></ul></details>';
  // animação dos números do pódio
  el.querySelectorAll('[data-cnt]').forEach(b => { const v = +b.dataset.cnt; if (!v || matchMedia('(prefers-reduced-motion: reduce)').matches) return; const t0 = performance.now(); const f = t => { const k = Math.min(1, (t - t0) / 900); b.textContent = Math.round(v * (1 - Math.pow(1 - k, 3))); if (k < 1) requestAnimationFrame(f); }; requestAnimationFrame(f); });
  el.querySelectorAll('[data-rkp]').forEach(b => b.onclick = () => { RK_PAPEL = b.dataset.rkp; render(); });
  el.querySelectorAll('[data-per]').forEach(b => b.onclick = () => { PER = b.dataset.per; LS.set('painel.per', PER); render(); });
  const colsR = ['rgt', 'pedido', 'rgquem', 'rgqtd', 'rgtec', 'rgdur', 'rgtxt', 'link'];
  el.querySelectorAll('[data-rk]').forEach(n => { const f = () => { const s = grupo.find(x => x.nome === n.dataset.rk); if (!s) return; openList(s.nome + ' · o que fez ' + R.nome + (s.retrab.length ? ' (' + s.retrab.length + ' retrabalho' + (s.retrab.length > 1 ? 's' : '') + ')' : ''), s.regs.concat(s.retrab.map(r => Object.assign(Object.create(r), { _rg: { t: r._rt.t, por: r._rt.por, txt: '⚠ ' + r._rt.txt + ' (' + r._rt.fonte + ')', qtd: r._rt.qtd || 0, produto: 'retrabalho', pessoas: [{ nome: s.nome, papel: '' }], tec: [] } }))).sort((a, b) => b._rg.t - a._rg.t), colsR); }; n.onclick = f; n.onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); f(); } }; });
}

function vPrazos(el) {
  const m = MODEL; const all = filt(m.cards, { dateFn: c => c.due });
  const chips = [['', 'Todos com alteração'], ['vencido', 'Prorrogado depois de vencido'], ['2x', 'Data mudou 2 ou mais vezes'], ['passou', 'Em dia pelo prazo atual, mas passou do 1º'], ['perto', 'Alterado a menos de 2 dias da entrega']];
  const sel = all.filter(c => prazoChip === 'vencido' ? c.prorrogVencido : prazoChip === '2x' ? c.nMud >= 2 : prazoChip === 'passou' ? c.pareceEmDiaMasPassou : prazoChip === 'perto' ? c.mudancas.some(x => x.perto) : c.nMud > 0);
  const conc = filt(m.cards.filter(c => c.concl && c.concl >= m.wStart), { dateFn: c => c.concl });
  const dA = conc.filter(c => c.dueConcl != null), okA = dA.filter(c => dayN(c.concl) <= dayN(c.dueConcl));
  const dO = conc.filter(c => c.firstDue != null && c.firstKnown), okO = dO.filter(c => dayN(c.concl) <= dayN(c.firstDue));
  const fins = filt(m.cards.filter(c => c.fim && c.fim >= m.wStart), { dateFn: c => c.fim });
  const dF = fins.filter(c => c.dueFim != null), okF = dF.filter(c => dayN(c.fim) <= dayN(c.dueFim));
  const wk = weeklySeries(filt(m.cards, { noPeriod: true }));
  const motivos = ['Não informado', 'Material/fornecedor', 'Arte/aprovação', 'Pagamento', 'Pedido do cliente', 'Produção/retrabalho', 'Comentário sem categoria'];
  const mudAll = all.flatMap(c => c.mudancas.map(x => Object.assign({ c }, x)));
  const bySet = {}; for (const x of mudAll) for (const s of x.c.setores) bySet[s] = (bySet[s] || 0) + 1;
  const withHist = m.cards.filter(c => c.histOk).length;
  el.innerHTML = '<h2>Prazos e remarcações</h2><p class="note">O prazo usado é a data de entrega do cartão do Trello. O quadro não separa prazo interno de produção e data prometida ao cliente, então nenhuma data aqui é tratada como compromisso com o cliente. Histórico de alterações lido: ' + m.windowDays + ' dias (desde ' + esc(fmtDY(m.wStart)) + '). Para cartões criados antes disso, o "1º prazo" é o primeiro visto no período.</p>' +
    '<div class="kpis"><div class="kpi"><span class="l">Concluídos no prazo vigente</span><span class="v">' + (dA.length ? Math.round(100 * okA.length / dA.length) + '%' : '—') + '</span><span class="k">' + okA.length + ' de ' + dA.length + ' concluídos com prazo conhecido · produção concluída</span></div>' +
    '<div class="kpi"><span class="l">Concluídos no 1º prazo</span><span class="v">' + (dO.length ? Math.round(100 * okO.length / dO.length) + '%' : '—') + '</span><span class="k">' + okO.length + ' de ' + dO.length + ' com 1º prazo conhecido (cartões criados no período)</span></div>' +
    '<div class="kpi"><span class="l">Finalizados no prazo</span><span class="v">' + (dF.length ? Math.round(100 * okF.length / dF.length) + '%' : '—') + '</span><span class="k">' + okF.length + ' de ' + dF.length + ' · movidos para Finalizados (entrega/retirada registrada)</span></div>' +
    '<div class="kpi"><span class="l">Pedidos com prazo alterado</span><span class="v">' + all.filter(c => c.nMud > 0).length + '</span><span class="k">eventos no período · ' + mudAll.length + ' alterações</span></div></div>' +
    '<div class="chips" role="group" aria-label="Filtros de remarcação">' + chips.map(([k, n]) => '<button type="button" data-chip="' + k + '" aria-pressed="' + (prazoChip === k) + '">' + esc(n) + ' (' + all.filter(c => k === 'vencido' ? c.prorrogVencido : k === '2x' ? c.nMud >= 2 : k === 'passou' ? c.pareceEmDiaMasPassou : k === 'perto' ? c.mudancas.some(x => x.perto) : c.nMud > 0).length + ')</button>').join('') + '</div>' +
    '<div class="toolbar">' + csvBtn('prazos') + '</div>' + table('prazos', sel, ['emp', 'ped', 'cli', 'setor', 'prim', 'ant', 'atual', 'nmud', 'dadd', 'ultmud', 'motmud', 'sit', 'link'], { sort: { k: 'nmud', d: -1 } }) +
    '<div class="grid2" style="margin-top:18px"><div class="panel"><h3>Remarcações por semana e motivo</h3>' + legend(motivos.map((n, i) => ({ name: n, color: i === 0 ? 'var(--cla)' : PAL[(i + 1) % PAL.length] }))) + '<div class="fig" id="figRem"></div><p class="note">Motivo = comentário do mesmo cartão até 1 dia antes ou depois da alteração, classificado por palavras-chave. Sem comentário: "Não informado".</p></div>' +
    '<div class="panel"><h3>No prazo: 1º prazo x prazo vigente</h3>' + legend([{ name: 'No prazo', color: 'var(--teal)' }, { name: 'Atrasado', color: 'var(--cla)' }]) + '<div class="fig" id="figOT" style="min-height:200px"></div><p class="note">Denominadores diferentes: o 1º prazo só é conhecido para cartões criados dentro do período lido.</p></div>' +
    '<div class="panel"><h3>Remarcações por setor</h3><div id="hbRemSet"></div></div></div>';
  el.querySelectorAll('[data-chip]').forEach(b => b.onclick = () => { prazoChip = b.dataset.chip; render(); });
  const series = motivos.map((n, i) => ({ name: n, vals: m.weeks.map(w => mudAll.filter(x => x.motivo === n && M.weekStart(x.t) === w).length), color: i === 0 ? 'var(--cla)' : PAL[(i + 1) % PAL.length] }));
  barSvg($('#figRem'), wk.semanas, series, { stacked: true, label: 'Remarcações por semana', onClick: (i, j) => { const w = m.weeks[i]; openList('Remarcações na semana de ' + fmtD(M.dayStart(w)) + ' · ' + motivos[j], [...new Set(mudAll.filter(x => x.motivo === motivos[j] && M.weekStart(x.t) === w).map(x => x.c))], ['emp', 'ped', 'cli', 'prim', 'ant', 'atual', 'nmud', 'ultmud', 'motmud', 'link']); } });
  barSvg($('#figOT'), ['1º prazo (n=' + dO.length + ')', 'Prazo vigente (n=' + dA.length + ')'], [{ name: 'No prazo', vals: [okO.length, okA.length], color: 'var(--teal)' }, { name: 'Atrasado', vals: [dO.length - okO.length, dA.length - okA.length], color: 'var(--cla)' }], { stacked: true, label: 'Pontualidade', onClick: (i, j) => { const src = i === 0 ? dO : dA; const due = c => i === 0 ? c.firstDue : c.dueConcl; openList((i === 0 ? '1º prazo' : 'Prazo vigente') + ' · ' + (j === 0 ? 'no prazo' : 'atrasados'), src.filter(c => (dayN(c.concl) <= dayN(due(c))) === (j === 0)), ['emp', 'ped', 'cli', 'setor', 'conc', 'prim', 'atual', 'nmud', 'sit', 'link']); } });
  $('#hbRemSet').innerHTML = hbars(Object.entries(bySet).sort((a, b) => b[1] - a[1]).map(([s, v]) => ({ key: s, label: SECTOR_N[s], parts: [{ name: 'alterações', v, color: 'var(--amb)' }] })));
  $('#hbRemSet').querySelectorAll('[data-hb]').forEach(b => b.onclick = () => openList('Remarcações · ' + SECTOR_N[b.dataset.hb], all.filter(c => c.nMud > 0 && c.setores.includes(b.dataset.hb)), ['emp', 'ped', 'cli', 'prim', 'ant', 'atual', 'nmud', 'ultmud', 'motmud', 'link']));
}

function vProd(el) {
  const m = MODEL; const cs = filt(m.cards, { noPeriod: true });
  const wk = weeklySeries(cs);
  const saldo = []; let acc = 0; wk.ent.forEach((e, i) => { acc += e - wk.con[i]; saldo.push(acc); });
  const st = stageStats(cs);
  const lead = cs.filter(c => c.concl && c.concl >= m.wStart && c.histOk).map(c => (c.concl - c.created) / DAY);
  const espera = cs.filter(c => c.inicio && c.chegada && c.inicio > c.chegada).map(c => bdBetween(c.chegada, c.inicio));
  const bdays = bdBetween(m.wStart, m.now) || 1;
  const sectorsAll = [...new Set(cs.flatMap(c => c.setores))];
  const rowsS = sectorsAll.map(s => { const x = cs.filter(c => c.setores.includes(s)); const lt = x.filter(c => c.concl && c.concl >= m.wStart && c.histOk).map(c => (c.concl - c.created) / DAY); const ent = x.filter(c => c.created >= m.wStart).length; const con = x.filter(c => c.concl && c.concl >= m.wStart).length; return { s, ent, con, saldo: ent - con, wip: x.filter(c => c.open && c.g === 'prod').length, fila: x.filter(c => c.open && c.g === 'casa').length, med: lt.length ? Math.round(median(lt) * 10) / 10 : null, p90: lt.length ? Math.round(pct(lt, .9) * 10) / 10 : null, n: lt.length, dia: Math.round(10 * con / bdays) / 10, pcs: x.filter(c => c.concl && c.concl >= m.wStart).reduce((a, c) => a + (c.qtd || 0), 0) }; }).sort((a, b) => b.ent - a.ent);
  const rowsE = ['Fortune', 'RMB', 'Evolute'].map(e => { const x = cs.filter(c => c.empresa === e); const ent = x.filter(c => c.created >= m.wStart).length, con = x.filter(c => c.concl && c.concl >= m.wStart).length; return { e, ent, con, saldo: ent - con, aberto: x.filter(c => c.open && M.OPEN_G.has(c.g)).length, venc: x.filter(c => c.vencido).length, dia: Math.round(10 * con / bdays) / 10 }; });
  const ret = cs.filter(c => c.retornos && c.retornos.length), reab = cs.filter(c => c.reaberto), refaz = cs.filter(c => c.labels.some(l => /REFAZER/i.test(l)) || /INCORRETO/i.test(c.cf.Layout || c.cf.LAYOUT || ''));
  const pers = personStats(Object.assign({}, m, { cards: cs }));
  const growth = sectorsAll.map(s => { const x = cs.filter(c => c.setores.includes(s)); const last4 = m.weeks.slice(-5, -1); let over = 0; for (const w of last4) { const a = M.dayStart(w), b = a + 7 * DAY; const e = x.filter(c => c.created >= a && c.created < b).length, k = x.filter(c => c.concl && c.concl >= a && c.concl < b).length; if (e > k) over++; } return { s, over }; }).filter(x => x.over >= 3);
  const td = (v, cls) => '<td class="' + (cls || 'n') + '">' + esc(v == null ? '—' : v) + '</td>';
  el.innerHTML = '<h2>Produtividade, capacidade e gargalos</h2><p class="note">Eventos no período de ' + m.windowDays + ' dias (' + esc(fmtDY(m.wStart)) + ' a hoje, ' + bdays + ' dias úteis). Não há horas trabalhadas nem capacidade de máquina no Trello: aqui aparecem volume e tempo de fluxo, não eficiência por hora nem ocupação. "Concluído" = pronto produção: entrou em "Pedido pronto - aguardando embalar" ou numa lista depois dela. Embalado (pronto total) aparece em Prontos e concluídos.</p>' +
    (growth.length ? '<div class="banner">Setores onde entrou mais trabalho do que foi concluído em 3 ou mais das últimas 4 semanas completas: ' + esc(growth.map(g => SECTOR_N[g.s]).join(', ')) + '. Confirme se é limitação de produção, falta de liberação ou cartão não movido no Trello.</div>' : '') +
    '<div class="grid2"><div class="panel"><h3>Entradas x conclusões por semana</h3>' + legend([{ name: 'Entraram', color: PAL[0] }, { name: 'Concluídos', color: PAL[1] }, { name: 'Saldo acumulado (linha)', color: 'var(--ink)' }]) + '<div class="fig" id="figW"></div></div>' +
    '<div class="panel"><h3>Fila com material na empresa no fim de cada semana</h3>' + legend([{ name: 'Pedidos na fila', color: PAL[0] }, { name: 'Idade mediana (dias, linha)', color: 'var(--ink)' }]) + '<div class="fig" id="figFila"></div><p class="note">Reconstruída a partir das movimentações; pedidos que entraram na fila antes do período contam a partir do início do período (idade subestimada).</p></div></div>' +
    '<h3>Por empresa</h3><div class="scroll"><table class="stack"><thead><tr><th>Empresa</th><th>Entraram</th><th>Concluídos</th><th>Saldo</th><th>Abertos agora</th><th>Vencidos agora</th><th>Concluídos/dia útil</th></tr></thead><tbody>' + rowsE.map(r => '<tr><td>' + esc(r.e) + '</td>' + td(r.ent) + td(r.con) + td(r.saldo) + td(r.aberto) + td(r.venc) + td(r.dia) + '</tr>').join('') + '</tbody></table></div>' +
    '<h3>Por setor (operações)</h3><div class="scroll"><table class="stack"><thead><tr><th>Setor</th><th>Entraram</th><th>Concluídos</th><th>Saldo</th><th>Em produção agora</th><th>Fila agora (material na empresa)</th><th>Entrada→conclusão mediana (dias)</th><th>P90 (dias)</th><th>Amostra</th><th>Concluídos/dia útil</th><th>Peças concluídas (descr.)</th></tr></thead><tbody>' + rowsS.map(r => '<tr class="click" data-sec="' + esc(r.s) + '"><td>' + esc(SECTOR_N[r.s]) + '</td>' + td(r.ent) + td(r.con) + td(r.saldo) + td(r.wip) + td(r.fila) + td(r.med) + td(r.p90) + td(r.n) + td(r.dia) + td(r.pcs ? r.pcs.toLocaleString('pt-BR') : '—') + '</tr>').join('') + '</tbody></table></div><p class="note">Peças somadas da descrição do cartão: tipos diferentes de produto não são comparáveis entre si; use como ordem de grandeza.</p>' +
    '<div class="grid2"><div class="panel"><h3>Tempo por etapa (dias corridos)</h3><div class="fig" id="figSt" style="min-height:300px"></div>' + legend([{ name: 'Mediana', color: PAL[0] }, { name: 'Percentil 90', color: PAL[1] }]) + '<p class="note">Só trechos com entrada e saída dentro do período. ' + st.map(x => STAGES[x.s].n + ': n=' + x.n).join(' · ') + '</p></div>' +
    '<div class="panel"><h3>Tempos de fluxo</h3><dl class="kv"><dt>Entrada → produção concluída</dt><dd>mediana ' + (lead.length ? (Math.round(median(lead) * 10) / 10) + ' dias, P90 ' + (Math.round(pct(lead, .9) * 10) / 10) + ' dias (n=' + lead.length + ')' : 'sem amostra') + '</dd><dt>Chegada do material → início</dt><dd>mediana ' + (espera.length ? median(espera) + ' du, P90 ' + pct(espera, .9) + ' du (n=' + espera.length + ')' : 'sem amostra') + '</dd><dt>Retornos de etapa</dt><dd><a href="#" data-drill="ret">' + ret.length + ' pedidos</a> voltaram de produção/pronto para etapa anterior</dd><dt>Reabertos após concluir</dt><dd><a href="#" data-drill="reab">' + reab.length + ' pedidos</a></dd><dt>Retrabalho rotulado</dt><dd><a href="#" data-drill="refaz">' + refaz.length + ' pedidos</a> com "pedido tem que refazer" ou layout incorreto</dd></dl></div></div>' +
    '<h3>Por pessoa (vendedor no título)</h3><p class="note">Carga atribuída e contexto, não autoria: o nome no cartão não prova quem executou cada etapa, e pedidos maiores ou com material de fornecedor pesam diferente.</p><div class="scroll"><table class="stack"><thead><tr><th>Vendedor</th><th>Abertos</th><th>Vencidos</th><th>Com bloqueio</th><th>Peças abertas (descr.)</th><th>Concluídos no período</th><th>Com prazo alterado</th></tr></thead><tbody>' + Object.entries(pers).sort((a, b) => b[1].aberto - a[1].aberto).map(([k, x]) => '<tr class="click" data-vend="' + esc(k) + '"><td>' + esc(k) + '</td>' + td(x.aberto) + td(x.vencido) + td(x.bloq) + td(x.pecas ? x.pecas.toLocaleString('pt-BR') : '—') + td(x.concl) + td(x.remarc) + '</tr>').join('') + '</tbody></table></div>';
  barSvg($('#figW'), wk.semanas, [{ name: 'Entraram', vals: wk.ent, color: PAL[0] }, { name: 'Concluídos', vals: wk.con, color: PAL[1] }], { line: { vals: saldo }, label: 'Entradas e conclusões', onClick: (i, j) => { const a = M.dayStart(m.weeks[i]), b = a + 7 * DAY; openList((j ? 'Concluídos' : 'Entraram') + ' na semana de ' + fmtD(a), cs.filter(c => j ? (c.concl && c.concl >= a && c.concl < b) : (c.created >= a && c.created < b)), ['emp', 'ped', 'cli', 'setor', 'entrada', 'conc', 'sit', 'link']); } });
  barSvg($('#figFila'), wk.semanas, [{ name: 'Na fila', vals: wk.filaN, color: PAL[0] }], { line: { vals: wk.filaMed }, label: 'Fila semanal' });
  barSvg($('#figSt'), st.map(x => STAGES[x.s].n.replace('Estoque: ', '').slice(0, 16)), [{ name: 'Mediana', vals: st.map(x => x.med), color: PAL[0] }, { name: 'P90', vals: st.map(x => x.p90), color: PAL[1] }], { label: 'Tempo por etapa', onClick: i => openList('Pedidos hoje na etapa ' + STAGES[st[i].s].n, cs.filter(c => c.open && c.stage === st[i].s), ['emp', 'ped', 'cli', 'setor', 'espera', 'prazo', 'link']) });
  el.querySelectorAll('tr[data-sec]').forEach(tr => tr.onclick = () => openList('Setor ' + SECTOR_N[tr.dataset.sec] + ' · abertos', cs.filter(c => c.open && M.OPEN_G.has(c.g) && c.setores.includes(tr.dataset.sec))));
  el.querySelectorAll('tr[data-vend]').forEach(tr => tr.onclick = () => openList('Vendedor ' + tr.dataset.vend + ' · abertos', cs.filter(c => c.open && M.OPEN_G.has(c.g) && (c.vend || '(sem vendedor)') === tr.dataset.vend)));
  bindDrill(el, { ret: ['Retornos de etapa', ret, ['emp', 'ped', 'cli', 'setor', 'etapa', 'prazo', 'sit', 'link']], reab: ['Reabertos após concluir', reab, ['emp', 'ped', 'cli', 'setor', 'etapa', 'prazo', 'sit', 'link']], refaz: ['Retrabalho rotulado', refaz, ['emp', 'ped', 'cli', 'setor', 'etapa', 'lay', 'prazo', 'link']] });
}

function vAlertas(el) {
  const m = MODEL; const o = filt(m.open).filter(c => c.alertas.length && (!alertSev || c.sev === alertSev)).sort((a, b) => b.urg - a.urg);
  const cnt = s => filt(m.open).filter(c => c.sev === s).length;
  el.innerHTML = '<h2>Central de alertas</h2><p class="note">Alertas visíveis ao abrir esta página, recalculados a cada leitura do Trello. Nenhuma notificação automática (e-mail, WhatsApp ou Trello) está configurada. Vários sinais do mesmo pedido aparecem agrupados numa linha.</p>' +
    (!pode('alertas') ? '<p class="note">Limites dos alertas: vence em até ' + P.horizonDU + ' du, parado após ' + P.paradoDU + ' du, sem atualização após ' + P.semAtualiz + ' dias, ' + P.remarcMin + ' remarcações. Só o administrador altera.</p>' : '<div class="panel"><h3>Limites dos alertas</h3><div class="params">' +
    [['horizonDU', 'Vence em até (dias úteis)'], ['paradoDU', 'Parado na etapa após (dias úteis)'], ['semAtualiz', 'Sem atualização após (dias)'], ['remarcMin', 'Remarcações para alertar']].map(([k, l]) => '<label>' + esc(l) + '<input type="number" min="0" max="60" data-p="' + k + '" value="' + P[k] + '"></label>').join('') +
    '<button type="button" id="btnP">Aplicar</button></div><p class="note">Critério inicial: não há prazos padrão por etapa registrados no Trello, então usamos 3 dias úteis para "vence em breve" e para "parado", 7 dias sem atualização e 2 remarcações. Ajuste e clique em Aplicar; vale para todos os usuários.</p></div>') +
    '<div class="chips">' + [['', 'Todas'], ['critico', 'Crítico'], ['alto', 'Alto'], ['medio', 'Médio'], ['baixo', 'Baixo']].map(([k, n]) => '<button type="button" data-sev="' + k + '" aria-pressed="' + (alertSev === k) + '">' + esc(n) + (k ? ' (' + cnt(k) + ')' : '') + '</button>').join('') + '</div>' +
    '<div class="toolbar">' + csvBtn('alertas') + '</div>' + table('alertas', o, ['sev', 'emp', 'ped', 'cli', 'setor', 'etapa', 'prazo', 'motivo', 'vend', 'acao', 'link'], { sort: null });
  el.querySelectorAll('[data-sev]').forEach(b => b.onclick = () => { alertSev = b.dataset.sev; render(); });
  const bp = $('#btnP'); if (bp) bp.onclick = async () => { el.querySelectorAll('[data-p]').forEach(i => { const v = parseInt(i.value, 10); if (!isNaN(v)) P[i.dataset.p] = v; }); LS.set('painel.params', P); try { if (db) await db.doc('metas/alertas').set(Object.assign({}, P)); } catch (e) { } rebuild(''); };
}

function vPlano(el) {
  el.innerHTML = '<div class="prose" id="planoTxt"></div><h2>O que os dados mostram agora</h2><div id="planoAuto"></div>';
  $('#planoTxt').innerHTML = window.PLANO_HTML || '<p class="note">Análise escrita ainda não publicada.</p>';
  const m = MODEL; const o = m.open.filter(c => !F.quadro || c.bk === F.quadro);
  const sect = {}; for (const c of o.filter(c => c.fila === 'A' || c.fila === 'B')) for (const s of c.setores) sect[s] = (sect[s] || 0) + 1;
  const topS = Object.entries(sect).sort((a, b) => b[1] - a[1]).slice(0, 3);
  const venc = o.filter(c => c.vencido); const vPre = venc.filter(c => c.g === 'pre').length, vCasa = venc.filter(c => c.g === 'casa').length, vProd = venc.filter(c => c.g === 'prod').length, vBloq = venc.filter(c => c.g === 'bloq').length;
  $('#planoAuto').innerHTML = '<ul class="prose">' +
    '<li>Dos ' + venc.length + ' pedidos vencidos e abertos: ' + vPre + ' ainda sem material na empresa, ' + vCasa + ' com material na empresa sem iniciar, ' + vProd + ' em produção e ' + vBloq + ' na lista Pendente.</li>' +
    '<li>Setores com mais pedidos prontos ou quase prontos para produzir (filas A e B): ' + esc(topS.map(([s, n]) => SECTOR_N[s] + ' (' + n + ')').join(', ') || 'nenhum') + '.</li>' +
    '<li>' + o.filter(c => c.fila === 'A').length + ' pedidos estão prontos para produzir sem nenhuma pendência registrada (fila A).</li>' +
    '<li>' + o.filter(c => c.lay.st !== 'ok' && (c.g === 'casa' || c.g === 'bloq')).length + ' pedidos com material na empresa esperam arte, layout ou aprovação.</li></ul>' +
    '<h3>Regras de automação sugeridas para o Trello (Butler), para você avaliar</h3><ol class="prose">' +
    '<li><b>Registrar motivo de remarcação.</b> Gatilho: quando a data de entrega de um cartão é alterada. Condição: o cartão não está em Finalizados. Ação: adicionar comentário "Prazo alterado: informe o motivo (material, arte, cliente, produção)" mencionando quem alterou.</li>' +
    '<li><b>Marcar chegada do material.</b> Gatilho: quando um cartão é movido para "ESTOQUE - MATERIAL CHEGOU". Ação: definir o campo Material como "Chegou" e adicionar a etiqueta de material chegou (a data fica registrada no histórico).</li>' +
    '<li><b>Início de produção explícito.</b> Gatilho: quando um cartão é movido para "PEDIDOS EM PRODUÇÃO". Ação: definir a data de início (start date) como agora.</li>' +
    '<li><b>Aviso de vencimento sem início.</b> Gatilho: todo dia útil às 7h30. Condição: cartões com entrega em até 1 dia útil nas listas "Material chegou" ou "Aguardando produção". Ação: adicionar a etiqueta URGENTE e comentar mencionando o responsável. (Só cria a notificação dentro do Trello; nada é enviado para fora.)</li></ol>';
}

function confResumo() {
  const C = RAW && RAW.conferencia; if (!C || C.erro || !Object.keys(C.boards).length) return null;
  let cartoes = 0, problemas = 0;
  for (const bk in C.boards) for (const l of C.boards[bk]) { if (l.lido) { cartoes += l.trello; problemas += l.faltando.length; } else if (!l.st && l.trello) problemas++; }
  return { cartoes, problemas, ok: problemas === 0 };
}
function vConferencia(el) {
  const C = RAW && RAW.conferencia; const m = MODEL;
  if (!C) { el.innerHTML = '<h2>Conferência com o Trello</h2><p class="note">A conferência roda ao fim de cada leitura completa. Aguarde a próxima atualização.</p>'; return; }
  const ign = (m.ignorados || []); const STN = s => s ? ((M.STAGES[s] || {}).n || s) : '';
  let html = '<h2>Conferência com o Trello</h2><p class="note">A cada leitura, a Central lê de novo, direto do Trello e por outro caminho, todos os cartões abertos dos dois quadros e compara lista por lista com o que usou nas contas. Última conferência: <b>' + esc(fmtDY(C.at) + ' ' + fmtDT(C.at).split(' ')[1]) + '</b>.</p>';
  if (C.erro) html += '<div class="banner">' + esc(C.erro) + '</div>';
  const r = confResumo();
  if (r) html += '<div class="banner ' + (r.ok ? 'info' : '') + '">' + (r.ok ? '<b>Tudo confere.</b> Os ' + r.cartoes + ' cartões abertos das listas de pedidos estão na Central, sem faltar nenhum.' : '<b>Atenção:</b> ' + r.problemas + ' diferença(s) entre o Trello e a Central. Veja abaixo.') + '</div>';
  for (const bk of Object.keys(C.boards)) {
    const ls = C.boards[bk]; const ped = id => m.cards.filter(c => c.open && c.bk === bk && c.listId === id).length; const ig = id => ign.filter(c => c.bk === bk && c.listId === id).length;
    html += '<h3 style="margin-top:22px">' + esc(BOARDS[bk].nome) + '</h3><div class="scroll"><table><thead><tr><th>Lista no Trello</th><th>Etapa na Central</th><th class="n">Cartões no Trello</th><th class="n">Pedidos contados</th><th class="n">Avisos ignorados</th><th>Situação</th></tr></thead><tbody>' +
      ls.map(l => { const p = ped(l.id), i = ig(l.id);
        const sit = !l.st ? (l.trello ? '<span class="sev alto">Lista nova, não lida</span>' : '<span class="sev baixo">Lista nova (vazia)</span>') : !l.lido ? '<span class="sev baixo">Fora da contagem (' + esc(STN(l.st)) + ')</span>' : l.faltando.length ? '<span class="sev critico">Faltam ' + l.faltando.length + '</span>' : (p + i === l.trello ? '<span class="sev baixo" style="color:var(--ok)">✓ confere</span>' : '<span class="sev medio">' + (p + i) + ' de ' + l.trello + '</span>');
        return '<tr><td>' + esc(l.nome) + (l.faltando.length ? '<br><span class="note">Não lidos: ' + l.faltando.map(f => esc(f.nome)).join('; ') + '</span>' : '') + '</td><td>' + esc(STN(l.st) || '—') + '</td><td class="n">' + l.trello + '</td><td class="n">' + (l.lido ? p : '—') + '</td><td class="n">' + (l.lido ? i : '—') + '</td><td>' + sit + '</td></tr>'; }).join('') + '</tbody></table></div>';
  }
  html += '<h3 style="margin-top:22px">Cartões que não são pedidos (' + ign.length + ')</h3><p class="note">Cartões abertos sem número de pedido no título: avisos, instruções e divisórias das colunas. Eles não entram em nenhuma conta. Se algum for um pedido de verdade, coloque o número no título do cartão no Trello.</p>' +
    (ign.length ? '<div class="scroll"><table><thead><tr><th>Quadro</th><th>Lista</th><th>Título do cartão</th></tr></thead><tbody>' + ign.map(c => '<tr><td>' + esc(BOARDS[c.bk].nome) + '</td><td>' + esc(c.lista) + '</td><td>' + (safeUrl(c.url) ? '<a href="' + esc(c.url) + '" target="_blank" rel="noopener">' + esc(c.nome) + '</a>' : esc(c.nome)) + '</td></tr>').join('') + '</tbody></table></div>' : '<p class="note">Nenhum.</p>');
  const o = m.open.filter(c => M.OPEN_G.has(c.g)); const semEnt = o.filter(c => !c.stageSince);
  html += '<h3 style="margin-top:22px">Tempo na etapa</h3><p class="note">' + (semEnt.length ? semEnt.length + ' pedido(s) sem data exata de entrada na etapa (o Trello não devolveu o histórico). Eles aparecem com “>”.' : 'Todos os pedidos têm a data exata de entrada na etapa atual, lida do histórico do próprio cartão.') + '</p>';
  el.innerHTML = html;
}
function vQualidade(el) {
  const m = MODEL; const all = m.cards.filter(c => !F.quadro || c.bk === F.quadro); const o = all.filter(c => c.open && M.OPEN_G.has(c.g));
  const cov = (lab, n, d) => '<tr><td>' + esc(lab) + '</td><td class="n">' + n + ' de ' + d + '</td><td class="n">' + (d ? Math.round(100 * n / d) : 0) + '%</td></tr>';
  const keyOf = c => c.bk + ':' + c.nums.join('/');
  const byKey = {}; for (const c of all.filter(c => c.open && c.nums.length)) (byKey[keyOf(c)] = byKey[keyOf(c)] || []).push(c);
  const dup = Object.values(byKey).filter(a => a.length > 1);
  const semNum = all.filter(c => c.open && !c.nums.length);
  const contra = o.filter(c => c.mat.st === 'ambiguo' || c.mat.st === 'ambiguo_lista');
  const semSetor = o.filter(c => c.setores[0] === 'ND');
  const desc = o.filter(c => c.setorFonte === 'descrição');
  const conc = all.filter(c => !c.open && (c.concl || c.fim));
  const evC = m.counts.events;
  el.innerHTML = '<h2>Qualidade dos dados</h2>' +
    '<div class="panel"><dl class="kv"><dt>Quadros consultados</dt><dd>FORTUNE GERAL e PRODUCAO EVOLUTE (escopo definido pelo Ronaldo em 09/12/2026). O quadro "Produção Setores Fortune" está visível, mas sem atividade desde 2024 e fora do escopo.</dd>' +
    '<dt>Fonte</dt><dd>' + esc(m.fonte === 'cópia' ? 'Cópia salva da última leitura (esta visualização não tem conexão com o Trello).' : 'Conexão ao vivo com o Trello pelo servidor da Central de Produção.') + '</dd>' +
    '<dt>Atualização</dt><dd>' + esc(fmtDY(m.now) + ' ' + fmtDT(m.now).split(' ')[1]) + ' (Brasília). Recarrega ao abrir, no botão "Atualizar agora" e a cada 10 minutos com a página aberta e visível.</dd>' +
    '<dt>Cartões ativos lidos</dt><dd>' + m.counts.open + ' cartões abertos nas listas de fluxo (todas as páginas). Listas de índice (Painel de controle, Gravações hoje/semana) foram ignoradas: seus cartões são títulos de setor, não pedidos.</dd>' +
    '<dt>Cartões arquivados lidos</dt><dd>' + m.counts.archivedRead + ' cartões concluídos ou arquivados no período, lidos um a um para obter etiquetas e setor (de ' + conc.length + ' identificados no histórico).</dd>' +
    '<dt>Histórico</dt><dd>' + evC + ' eventos (movimentações, prazos, criações, arquivamentos e comentários) de ' + esc(fmtDY(m.wStart)) + ' a ' + esc(fmtDY(m.now)) + ' (' + m.windowDays + ' dias). Pode ampliar para 90 ou 120 dias no topo.</dd>' +
    '<dt>Comentários</dt><dd>Todos os comentários dos dois quadros no período, completos (sem cortar o texto), mais o histórico inteiro de comentários dos pedidos abertos criados antes do período' + (m.counts.comAntigos ? ' (' + m.counts.comAntigos + ' comentários antigos lidos cartão a cartão)' : '') + '.</dd>' +
    '<dt>Campos personalizados</dt><dd>' + m.counts.cfRead + ' de ' + m.counts.open + ' cartões abertos com campos lidos.</dd></dl></div>' +
    (m.errors.length ? '<div class="banner">' + m.errors.map(esc).join('<br>') + '</div>' : '') +
    '<h3>Cobertura de campos sensíveis (pedidos abertos com produção não concluída)</h3><div class="scroll"><table><thead><tr><th>Campo</th><th>Preenchido</th><th>%</th></tr></thead><tbody>' +
    cov('Prazo (data de entrega)', o.filter(c => c.due != null).length, o.length) + cov('Vendedor no título', o.filter(c => c.vend).length, o.length) + cov('Número do pedido no título', o.filter(c => c.nums.length).length, o.length) +
    cov('Setor identificado (campo ou etiqueta)', o.filter(c => c.setorFonte === 'campo' || c.setorFonte === 'etiqueta').length, o.length) + cov('Setor só pela descrição', desc.length, o.length) +
    cov('Material registrado (campo, etiqueta ou lista)', o.filter(c => !['sem_info', 'nao_inf'].includes(c.mat.st)).length, o.length) + cov('Layout registrado', o.filter(c => c.lay.st !== 'sem_info').length, o.length) +
    cov('Quantidade legível na descrição', o.filter(c => c.qtd).length, o.length) + cov('Histórico completo (criado no período)', o.filter(c => c.histOk).length, o.length) + cov('Data de entrada na etapa atual conhecida', o.filter(c => c.stageSince).length, o.length) +
    '</tbody></table></div>' +
    '<h3>Pontos para corrigir no Trello</h3><ul class="prose">' +
    '<li><a href="#" data-drill="dup">' + dup.length + ' números de pedido</a> aparecem em mais de um cartão aberto (podem ser pedidos divididos por setor; só são consolidados como um pedido na contagem de pedidos únicos).</li>' +
    '<li><a href="#" data-drill="semnum">' + semNum.length + ' cartões abertos</a> sem número de pedido no título.</li>' +
    '<li><a href="#" data-drill="contra">' + contra.length + ' pedidos</a> com sinais contraditórios de material (ex.: campo "Chegou" mas cartão ainda em Compras).</li>' +
    '<li><a href="#" data-drill="semset">' + semSetor.length + ' pedidos</a> sem setor identificável.</li>' +
    '<li>O prazo do cartão não diferencia data de produção e data prometida ao cliente.</li>' +
    '<li>Não existe registro de aprovação de arte pelo cliente: "layout anexado/impresso" é tratado como arte liberada para produção.</li>' +
    '<li>Motivo de remarcação só é conhecido quando alguém comenta no cartão perto da alteração.</li>' +
    '<li>Feriados não são descontados dos dias úteis.</li></ul>';
  bindDrill(el, { dup: ['Mesmo número em mais de um cartão', dup.flat(), ['emp', 'ped', 'cli', 'etapa', 'lista', 'setor', 'prazo', 'link']], semnum: ['Sem número no título', semNum, ['quadro', 'cli', 'lista', 'prazo', 'link']], contra: ['Material com sinais contraditórios', contra, ['emp', 'ped', 'cli', 'etapa', 'evid', 'prazo', 'link']], semset: ['Sem setor identificado', semSetor, ['emp', 'ped', 'cli', 'etapa', 'prazo', 'link']] });
}

function vComo(el) {
  const rows = bk => Object.entries(BOARDS[bk].lists).map(([id, s]) => { const ex = MODEL.cards.find(c => c.bk === bk && c.listId === id); return '<tr><td>' + esc(ex ? ex.lista : (MODEL.cards.flatMap(c => c.moves).find(x => x.toId === id) || {}).toN || id) + '</td><td>' + esc(STAGES[s].n) + '</td><td>' + esc(GROUPS[STAGES[s].g]) + '</td></tr>'; }).join('');
  el.innerHTML = '<div class="prose"><h2>Como ler o painel</h2>' +
    '<p>O painel lê os quadros <a href="' + BOARDS.FG.url + '" target="_blank" rel="noopener">FORTUNE GERAL</a> e <a href="' + BOARDS.EV.url + '" target="_blank" rel="noopener">PRODUCAO EVOLUTE</a> direto do Trello, com a conta conectada de quem abre a página. Nada é alterado no Trello.</p>' +
    '<h3>Fluxo real, da entrada à entrega</h3><p>Pedido novo (e-mail) → aguardando pagamento → pedido confirmado → compras → material comprado → estoque aguardando chegar → <b>material chegou/separado</b> → <b>aguardando produção</b> → <b>em produção</b> → <b>pedido pronto - aguardando embalar</b> (aqui conta como <b>pronto produção</b>: é o que mede os operadores, a meta do dia e o ranking) → <b>pedidos prontos</b> (aqui conta como <b>pronto total</b>: já embalado; a embalagem é medida à parte) → aguardando retorno do cliente / retirada / entrega / envio → finalizado (o cartão é arquivado logo depois). "Pendente" e "Pendência de mercadoria" são desvios do fluxo.</p>' +
    '<p>Não há listas separadas para arte, aprovação do cliente, acabamento ou conferência. A arte aparece no campo "Layout" (anexado, impresso, pendente, incorreto) e em etiquetas. Não há checklists nos cartões.</p>' +
    '<h3>Um pedido = um cartão</h3><p>Cada pedido tem um cartão com título "número - cliente - vendedor". Os setores (laser, silk screen, silk cilíndrico, DTF UV, DTF têxtil, digital UV, sublimação, transfer, resinado, adesivo, terceirizado) aparecem como etiquetas e, no FORTUNE GERAL, como caixas de seleção. Um pedido com dois setores conta como 1 pedido e 2 operações. Cartões com o mesmo número são listados em Qualidade dos dados.</p>' +
    '<h3>Empresa</h3><p>PRODUCAO EVOLUTE = Evolute. No FORTUNE GERAL, cartões com "RMB" no título ou campo Empresa = RMB são RMB; os demais são Fortune.</p>' +
    '<h3>Listas e etapas</h3><div class="scroll"><table><thead><tr><th>Lista no FORTUNE GERAL</th><th>Etapa no painel</th><th>Grupo</th></tr></thead><tbody>' + rows('FG') + '</tbody></table></div>' +
    '<div class="scroll" style="margin-top:10px"><table><thead><tr><th>Lista no PRODUCAO EVOLUTE</th><th>Etapa no painel</th><th>Grupo</th></tr></thead><tbody>' + rows('EV') + '</tbody></table></div>' +
    '<h3>Definições</h3><ul><li><b>Em aberto</b>: produção não concluída (grupos antes do material, material na empresa, em produção e pendente).</li><li><b>Atrasado</b>: prazo do cartão já passou e não está marcado como concluído.</li><li><b>Material recebido</b>: o cartão passou pela lista "material chegou" ou está numa lista posterior, ou tem campo Material = Chegou/Estoque/Do cliente, ou etiqueta equivalente.</li><li><b>Liberado para produção</b>: entrada na lista "aguardando produção".</li><li><b>Produção iniciada</b>: entrada na lista "em produção". <b>Concluída</b> (pronto produção): entrada em "Pedido pronto - aguardando embalar" ou lista posterior. <b>Embalado</b> (pronto total): entrada em "Pedidos prontos" ou lista posterior. <b>Entregue</b>: movido para Finalizados.</li><li><b>Dias úteis (du)</b>: segunda a sexta, sem descontar feriados.</li><li><b>Tempo na etapa</b>: desde a última entrada na lista atual; com "&gt;" quando a entrada foi antes do histórico lido.</li></ul>' +
    '<h3>Atualização e acesso</h3><p>Cada pessoa entra com o próprio usuário e senha. O servidor lê o Trello com uma chave única e guarda a última leitura; se o Trello estiver fora do ar, o painel mostra essa cópia com a data no topo. As análises recalculam a cada leitura; não há notificações automáticas.</p></div>';
}

/* ---------------- início ---------------- */
$('#dlgX').onclick = () => $('#dlg').close();
$('#gq').addEventListener('input', e => { F.q = e.target.value; const fq = document.querySelector('[data-f=q]'); if (fq) fq.value = F.q; render(); });
$('#btnRel').onclick = () => { if (MODEL) gerarRelatorio(); };
// PDF da tela atual: o navegador salva em PDF ("Salvar como PDF"); o nome do arquivo vem do título
function baixarPdfTela() {
  if (!MODEL) return;
  const tn = (TABS.find(t => t[0] === TAB) || TABS[0])[1]; const qn = F.quadro === 'FG' ? 'Fortune Geral' : F.quadro === 'EV' ? 'Produção Evolute' : 'Fortune, RMB e Evolute';
  $('#phT').textContent = tn + ' · ' + qn;
  $('#phS').textContent = 'Central de Produção · gerado em ' + fmtDY(Date.now()) + ' ' + fmtDT(Date.now()).split(' ')[1] + ' (Brasília) · período: ' + perRange().nome + ' · Trello lido em ' + fmtDT(RAW.fetchedAt);
  const old = document.title; document.title = 'Central de Produção - ' + tn + ' - ' + fmtDY(Date.now()).replace(/\//g, '-');
  const volta = () => { document.title = old; window.removeEventListener('afterprint', volta); };
  window.addEventListener('afterprint', volta); setTimeout(() => window.print(), 50);
}
$('#btnPdf').onclick = baixarPdfTela;
if (!pode('relatorio')) $('#btnPdf').hidden = true;
if (!pode('relatorio')) $('#btnRel').hidden = true;
$('#btnFiltros').onclick = () => { const on = $('#filters').classList.toggle('on'); $('#btnFiltros').setAttribute('aria-expanded', on); };
$('#btnRefresh').onclick = () => { if (!mcp) { toast('Sem conexão com o Trello nesta visualização.'); return; } loadAll(false); };
$('#selJanela').onchange = () => { if (mcp) loadAll(false); };
window.addEventListener('hashchange', () => { const h = location.hash.replace('#', ''); if (TABS.some(t => t[0] === h)) { TAB = h; render(); } });
(async () => {
  const cached = LS.get('painel.raw');
  if (cached && cached.boards) { RAW = cached; RAW.fonte = 'cópia local'; $('#selJanela').value = String(RAW.windowDays || 60); rebuild('Mostrando a última leitura deste navegador enquanto atualiza…'); }
  const C = window.claude;
  if (!C || !C.use) { if (!RAW) $('#main').innerHTML = '<div class="banner">Esta visualização não tem acesso a conectores. Abra a página no claude.ai com o Trello conectado.</div>'; return; }
  [db, dl] = await Promise.all([C.use('db').catch(() => null), C.use('downloads').catch(() => null)]);
  mcp = await C.use('mcp').catch(() => null);
  if (!mcp) {
    const snap = await loadSnapshot();
    if (snap) { RAW = snap; rebuild(''); showBanner('Sem conexão com o Trello nesta visualização: mostrando a cópia salva em ' + fmtDY(snap.fetchedAt) + ' ' + fmtDT(snap.fetchedAt).split(' ')[1] + '. Conecte o Trello no claude.ai para ver ao vivo.'); }
    else if (!RAW) $('#main').innerHTML = '<div class="banner">Sem conexão com o servidor e sem cópia salva. Recarregue a página em alguns minutos.</div>';
    return;
  }
  loadEquipe();
  // limites dos alertas: definidos pelo administrador e iguais para todos
  try { const d = await db.doc('metas/alertas').get(); if (d && d.exists) { const v = d.data(); for (const k of Object.keys(P)) if (Number.isFinite(v[k])) P[k] = v[k]; } } catch (e) { }
  // abre rápido: sem cópia neste navegador, mostra a última leitura salva no servidor enquanto lê o Trello
  if (!RAW) { const snap = await loadSnapshot().catch(() => null); if (snap && snap.boards) { RAW = snap; RAW.fonte = 'cópia do servidor'; $('#selJanela').value = String(RAW.windowDays || 60); rebuild('Mostrando a última leitura salva enquanto atualiza…'); } }
  // leitura recente (menos de 30 min): só busca o que mudou desde então, em vez de reler tudo
  const recente = RAW && RAW.boards && RAW.fetchedAt && Date.now() - RAW.fetchedAt < 30 * 60e3 && String(RAW.windowDays) === $('#selJanela').value;
  await loadAll(!!recente);
  setInterval(() => { if (document.visibilityState === 'visible' && !loading && Date.now() - lastFullAt > 9.5 * 60e3) loadAll(true); }, 60e3);
})();
}
