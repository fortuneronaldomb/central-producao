'use strict';
/*
 * Tradução das chamadas que o painel fazia ao conector Trello do claude.ai
 * (trelloReadCard / trelloReadBoard) para a API REST do Trello.
 * O formato devolvido imita o do conector, para o app.js continuar igual ao artifact.
 */

const API = 'https://api.trello.com/1';
const oid = s => String(s || '').split('/').pop();

class TrelloError extends Error {
  constructor(code, message, extra) { super(message); this.code = code; Object.assign(this, extra || {}); }
}

function createTrello(opts) {
  const key = String(opts.key || '').trim(), token = String(opts.token || '').trim();
  const fetchImpl = opts.fetch || globalThis.fetch;
  const allowedBoards = new Set((opts.boards || []).map(oid));
  const cacheTtl = opts.cacheTtlMs == null ? 45e3 : opts.cacheTtlMs;
  const minGap = opts.minGapMs == null ? 110 : opts.minGapMs; // ~9 leituras/s, abaixo do limite de 100 a cada 10 s por token

  const cache = new Map(); // url -> { at, data }
  const inflight = new Map();
  let nextSlot = 0;
  const boardOfList = new Map();
  const boardOfCard = new Map();
  const cfDefs = new Map(); // idCustomField -> { name, type, options: Map }
  let cfLoadedAt = 0;

  async function slot() {
    const now = Date.now(); const at = Math.max(now, nextSlot); nextSlot = at + minGap;
    if (at > now) await new Promise(r => setTimeout(r, at - now));
  }

  async function get(path, params, ttl) {
    const u = new URL(API + path);
    for (const [k, v] of Object.entries(params || {})) if (v != null) u.searchParams.set(k, String(v));
    const cacheKey = u.toString();
    const ttlMs = ttl == null ? cacheTtl : ttl;
    const hit = cache.get(cacheKey);
    if (hit && Date.now() - hit.at < ttlMs) return hit.data;
    if (inflight.has(cacheKey)) return inflight.get(cacheKey);
    const p = (async () => {
      await slot();
      u.searchParams.set('key', key); u.searchParams.set('token', token);
      let res;
      try { res = await fetchImpl(u.toString(), { headers: { Accept: 'application/json' } }); }
      catch (e) { throw new TrelloError('tool_error', 'Falha de rede ao falar com o Trello', { retryable: true }); }
      if (res.status === 429) {
        const ra = parseInt(res.headers && res.headers.get && res.headers.get('retry-after'), 10) || 0;
        throw new TrelloError('rate_limited', 'Trello 429 rate limit', { retryable: true, retryAfterMs: ra * 1000 });
      }
      if (res.status === 401) {
        let txt = ''; try { txt = String(await res.text()).slice(0, 200); } catch (e) { }
        console.error('Trello 401 em ' + path + ': ' + txt + ' (key com ' + key.length + ' caracteres, token com ' + token.length + ')');
        throw new TrelloError('needs_reauth', 'Trello 401: ' + (txt || 'chave ou token inválidos'));
      }
      if (res.status === 404) throw new TrelloError('not_found', 'Trello 404');
      if (!res.ok) throw new TrelloError('tool_error', 'Trello ' + res.status, { retryable: res.status >= 500 });
      const data = await res.json();
      if (ttlMs > 0) cache.set(cacheKey, { at: Date.now(), data });
      if (cache.size > 5000) { const old = Date.now() - ttlMs; for (const [k, v] of cache) if (v.at < old) cache.delete(k); }
      return data;
    })();
    inflight.set(cacheKey, p);
    try { return await p; } finally { inflight.delete(cacheKey); }
  }

  /* ----- controle de acesso: só os quadros configurados ----- */
  function checkBoard(idBoard) {
    if (allowedBoards.size && !allowedBoards.has(idBoard)) throw new TrelloError('blocked_by_policy', 'Quadro fora do escopo da Central de Produção');
  }
  async function listBoard(listId) {
    if (!boardOfList.has(listId)) { const l = await get('/lists/' + listId, { fields: 'idBoard,name' }, 3600e3); boardOfList.set(listId, l.idBoard); }
    checkBoard(boardOfList.get(listId));
  }
  async function cardBoard(cardId) {
    if (!boardOfCard.has(cardId)) { const c = await get('/cards/' + cardId, { fields: 'idBoard' }, 3600e3); boardOfCard.set(cardId, c.idBoard); }
    checkBoard(boardOfCard.get(cardId));
  }

  /* ----- formatos ----- */
  const listNames = new Map();
  async function listName(listId) {
    if (!listNames.has(listId)) { try { const l = await get('/lists/' + listId, { fields: 'idBoard,name' }, 3600e3); listNames.set(listId, l.name); boardOfList.set(listId, l.idBoard); } catch (e) { listNames.set(listId, ''); } }
    return listNames.get(listId);
  }
  function card(c, list) {
    return {
      id: c.id, name: c.name, url: c.url || (c.shortLink ? 'https://trello.com/c/' + c.shortLink : undefined), desc: c.desc || '',
      labels: (c.labels || []).map(l => ({ name: l.name, color: l.color })), due: c.due || null, dueComplete: !!c.dueComplete,
      startedAt: c.start || null, lastActivityAt: c.dateLastActivity || null, list: list || (c.idList ? { id: c.idList, name: '' } : null),
      closed: !!c.closed, members: (c.members || []).map(m => ({ fullName: m.fullName })),
      // campos personalizados já vêm junto quando pedidos (evita uma leitura por cartão)
      customFieldItems: Array.isArray(c.customFieldItems) ? c.customFieldItems.map(cfItem).filter(Boolean) : undefined
    };
  }
  const CARD_FIELDS = 'id,name,url,shortLink,desc,labels,due,dueComplete,start,dateLastActivity,idList,idBoard,closed';
  const cardUrl = d => d && d.card ? (d.card.shortLink ? 'https://trello.com/c/' + d.card.shortLink : undefined) : undefined;
  function activity(a) {
    const d = a.data || {};
    const o = { id: a.id, type: a.type, date: a.date, creator: { fullName: a.memberCreator && a.memberCreator.fullName } };
    if (d.card) o.card = { id: d.card.id, name: d.card.name, url: cardUrl(d) };
    if (d.listBefore) o.listBefore = { id: d.listBefore.id, name: d.listBefore.name };
    if (d.listAfter) o.listAfter = { id: d.listAfter.id, name: d.listAfter.name };
    if (a.type === 'updateCard' && d.old && 'due' in d.old) o.dueDate = (d.card && d.card.due) || null;
    if (a.type === 'commentCard') o.commentText = (d.text || '');
    if (d.attachment) o.attachment = { name: d.attachment.name };
    if (d.member || a.member) o.member = { fullName: (a.member && a.member.fullName) || (d.member && d.member.name) };
    return o;
  }
  // tipos do conector -> filtros de ação da API REST
  const TYPE_FILTER = {
    MOVE_CARD: ['updateCard:idList'], UPDATE_CARD_DUE: ['updateCard:due'], CREATE_CARD: ['createCard'],
    CREATE_CARD_FROM_EMAIL: ['emailCard'], COPY_CARD: ['copyCard'], UPDATE_CARD_CLOSED: ['updateCard:closed'], COMMENT: ['commentCard']
  };
  function filterOf(types) {
    const f = new Set(); for (const t of [].concat(types || [])) for (const x of (TYPE_FILTER[t] || [])) f.add(x);
    return f.size ? [...f].join(',') : 'all';
  }

  async function loadCfDefs() {
    if (cfDefs.size && Date.now() - cfLoadedAt < 3600e3) return;
    for (const b of allowedBoards) {
      const defs = await get('/boards/' + b + '/customFields', {}, 3600e3);
      for (const f of defs || []) cfDefs.set(f.id, { name: f.name, type: f.type, options: new Map((f.options || []).map(o => [o.id, o.value && o.value.text])) });
    }
    cfLoadedAt = Date.now();
  }
  function cfItem(it) {
    const def = cfDefs.get(it.idCustomField); if (!def) return null;
    const v = it.value || {}; let value;
    if (def.type === 'list') value = { text: def.options.get(it.idValue) || '' };
    else if (def.type === 'checkbox') value = { checked: v.checked === true || v.checked === 'true' };
    else if (def.type === 'number') value = { number: v.number == null ? null : Number(v.number) };
    else if (def.type === 'date') value = { date: v.date || null };
    else value = { text: v.text || '' };
    return { customField: { id: it.idCustomField, name: def.name, type: def.type }, value };
  }

  /* ----- ações ----- */
  // ctx.boards: quadros que este usuário pode ver (ids). Sem ctx, todos os configurados.
  const userOk = (ctx, idBoard) => !ctx || !ctx.boards || ctx.boards.has(idBoard);
  const userCheck = (ctx, idBoard) => { if (!userOk(ctx, idBoard)) throw new TrelloError('blocked_by_policy', 'Você não tem permissão para este quadro'); };
  async function trelloReadCard(input, ctx) {
    const a = input.action;
    if (a === 'list_by_list') {
      const listId = oid(input.listId); await listBoard(listId);
      if (!userOk(ctx, boardOfList.get(listId))) return { cards: { nodes: [], pageInfo: { hasNextPage: false, endCursor: null } } };
      const name = await listName(listId);
      let comCf = true; try { await loadCfDefs(); } catch (e) { comCf = false; } // sem as definições, o painel lê os campos cartão a cartão
      const cs = await get('/lists/' + listId + '/cards', Object.assign({ fields: CARD_FIELDS, members: 'true', member_fields: 'fullName' }, comCf ? { customFieldItems: 'true' } : {}));
      for (const c of cs) boardOfCard.set(c.id, c.idBoard);
      return { cards: { nodes: cs.map(c => card(c, { id: listId, name })), pageInfo: { hasNextPage: false, endCursor: null } } };
    }
    if (a === 'get') {
      const id = oid(input.cardIdOrUrl);
      const c = await get('/cards/' + id, { fields: CARD_FIELDS, members: 'true', member_fields: 'fullName', list: 'true', list_fields: 'name' }, 6 * 3600e3);
      boardOfCard.set(c.id, c.idBoard); checkBoard(c.idBoard); userCheck(ctx, c.idBoard);
      return { card: card(c, c.list ? { id: c.list.id, name: c.list.name } : null) };
    }
    if (a === 'list_custom_field_items') {
      const id = oid(input.cardIdOrUrl); await cardBoard(id); userCheck(ctx, boardOfCard.get(id)); await loadCfDefs();
      const items = await get('/cards/' + id + '/customFieldItems', {});
      return { customFieldItems: (items || []).map(cfItem).filter(Boolean) };
    }
    if (a === 'list_activity') {
      const id = oid(input.cardIdOrUrl); await cardBoard(id); userCheck(ctx, boardOfCard.get(id));
      const limit = Math.min(Math.max(parseInt(input.limit, 10) || 50, 1), 1000);
      const acts = await get('/cards/' + id + '/actions', { filter: 'all', limit, before: input.cursor || undefined, memberCreator_fields: 'fullName' });
      const last = acts[acts.length - 1];
      return { activity: acts.map(activity), pageInfo: { hasNextPage: acts.length === limit, endCursor: last ? last.id : null } };
    }
    if (a === 'list_comments') {
      const id = oid(input.cardIdOrUrl); await cardBoard(id); userCheck(ctx, boardOfCard.get(id));
      const limit = Math.min(Math.max(parseInt(input.limit, 10) || 50, 1), 1000);
      const acts = await get('/cards/' + id + '/actions', { filter: 'commentCard', limit, before: input.cursor || undefined, memberCreator_fields: 'fullName' });
      const last = acts[acts.length - 1];
      return { comments: acts.map(x => ({ id: x.id, text: (x.data && x.data.text) || '', createdAt: x.date, creator: { fullName: x.memberCreator && x.memberCreator.fullName } })), pageInfo: { hasNextPage: acts.length === limit, endCursor: last ? last.id : null } };
    }
    if (a === 'list_attachments') {
      const id = oid(input.cardIdOrUrl); await cardBoard(id); userCheck(ctx, boardOfCard.get(id));
      const at = await get('/cards/' + id + '/attachments', { fields: 'name,fileName,url,isUpload,date' });
      return { attachments: (at || []).slice(0, Math.min(parseInt(input.limit, 10) || 50, 1000)).map(x => ({ name: x.name, fileName: x.fileName, url: x.url, isUpload: !!x.isUpload, createdAt: x.date })) };
    }
    if (a === 'list_by_board') {
      // conferência: todos os cartões abertos do quadro agrupados por lista, numa leitura direta e independente
      const b = oid(input.boardIdOrUrl); checkBoard(b);
      if (!userOk(ctx, b)) return { lists: [], hasNextPage: false, nextCursor: null };
      const [ls, cs] = await Promise.all([get('/boards/' + b + '/lists', { filter: 'open', fields: 'name,pos' }), get('/boards/' + b + '/cards/open', { fields: 'id,name,idList' })]);
      const by = new Map(ls.map(l => [l.id, { id: l.id, name: l.name, cards: [] }]));
      for (const c of cs) { const l = by.get(c.idList); if (l) l.cards.push({ id: c.id, name: c.name }); }
      return { lists: [...by.values()], hasNextPage: false, nextCursor: null };
    }
    throw new TrelloError('tool_error', 'Ação não suportada: trelloReadCard/' + a);
  }

  async function trelloReadBoard(input, ctx) {
    if (input.action === 'list_activity') {
      const b = oid(input.boardId); checkBoard(b);
      if (!userOk(ctx, b)) return { activities: [], hasMore: false, nextCursor: null };
      const limit = 1000; // a API REST aceita até 1000 por página; menos idas ao Trello
      const acts = await get('/boards/' + b + '/actions', { filter: filterOf(input.type), limit, before: input.cursor || undefined, memberCreator_fields: 'fullName' });
      const last = acts[acts.length - 1];
      return { activities: acts.map(activity), hasMore: acts.length === limit, nextCursor: last ? last.id : null };
    }
    throw new TrelloError('tool_error', 'Ação não suportada: trelloReadBoard/' + input.action);
  }

  async function callTool(tool, input, ctx) {
    if (!key || !token) throw new TrelloError('server_not_connected', 'TRELLO_KEY e TRELLO_TOKEN não configurados no servidor');
    input = input || {};
    if (tool === 'trelloReadCard') return trelloReadCard(input, ctx);
    if (tool === 'trelloReadBoard') return trelloReadBoard(input, ctx);
    throw new TrelloError('not_in_manifest', 'Ferramenta não disponível: ' + tool);
  }

  return { callTool, _filterOf: filterOf, _activity: activity };
}

module.exports = { createTrello, TrelloError, oid };
