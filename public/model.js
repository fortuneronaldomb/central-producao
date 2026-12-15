/* Modelo de dados do painel: funções puras, sem DOM. Recebe o que foi lido do Trello e devolve o modelo calculado. */
(function (G) {
'use strict';
const DAY = 864e5, OFF = 3 * 3600e3; // Brasília = UTC-3 (sem horário de verão)
const dayN = t => Math.floor((t - OFF) / DAY);
const wd = d => ((d + 4) % 7 + 7) % 7; // 0 = domingo
const isBD = d => { const w = wd(d); return w !== 0 && w !== 6; };
function bdBetween(t1, t2) { const a = dayN(t1), b = dayN(t2); if (b <= a) return 0; let n = 0; for (let d = a + 1; d <= b; d++) if (isBD(d)) n++; return n; }
function addBD(d, n) { let x = d; while (n > 0) { x++; if (isBD(x)) n--; } return x; }
const dayStart = d => d * DAY + OFF;
const weekStart = t => { const d = dayN(t); return d - ((wd(d) + 6) % 7); }; // segunda-feira
const oid = s => String(s || '').split('/').pop();
const tsOfId = id => parseInt(oid(id).slice(0, 8), 16) * 1000;
const norm = s => String(s || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toUpperCase();

const BOARDS = {
  FG: { key: 'FG', nome: 'FORTUNE GERAL', id: 'ari:cloud:trello::board/workspace/5ce2ba5ec66b4a2f9e57d2f4/5ce2b1f7f1bdde76a1695e79', url: 'https://trello.com/b/G4qo1X46/fortune-geral', ws: '5ce2ba5ec66b4a2f9e57d2f4',
    lists: {
      '62dff0d4821ad8378ac6875b': 'painel', '68b6df9893556dec9eeb0e16': 'painel', '68b057c088ef10cf48c3080e': 'painel',
      '62d9abb874a98143c7109bc2': 'entrada', '5f3ec941f6c350659012d069': 'pagamento', '610aaf093e7db476cb772330': 'pedido',
      '5de7f0110934a56dbc77b2d9': 'compras', '5ce409595c313c12433ffd71': 'comprado', '641083c448d5d906ed12dc7d': 'aguard_chegada',
      '66a10373665cf2f15b1ab8f5': 'pendencia_merc', '6718fd354c33dc8b936b7595': 'material_chegou', '5ce55462220ee981e5b779e1': 'fila_producao',
      '637be0a9dd5d550422bbd73f': 'em_producao', '5d2caa176bb5a56a40db1e69': 'pendente', '6883d8743078c63b5dde904c': 'embalar',
      '5ce3f3aa614e950e05b08fbe': 'pronto', '5ce2b251f9e3fd895061d58e': 'pronto_cliente', '65089765ee0382f8e3fffdff': 'pronto_cliente',
      '640f8a0e5c8edef998b14f2f': 'expedicao', '64c162509bf31b8a91e64089': 'expedicao', '5e46e803443093730f5b88c2': 'expedicao',
      '5ce2b24644f9618318c71af8': 'finalizado', '6846db88ec2e4c3c6a6e99df': 'fora', '62d71a9d360019047f91dc14': 'fora', '62ff85f39baa5673d0d53222': 'cancelado'
    } },
  EV: { key: 'EV', nome: 'PRODUCAO EVOLUTE', id: 'ari:cloud:trello::board/workspace/5ce308e14d9a7d21a0df1fff/5ce2ce6eaa53978d1a1b1366', url: 'https://trello.com/b/ffvD3skz/producao-evolute', ws: '5ce308e14d9a7d21a0df1fff',
    lists: {
      '62dea42f0fcc6674b9598a2d': 'painel', '5f44012f9c1c342f5fad541c': 'pagamento', '63b5b1f3ae71f204ae0e75ed': 'entrada', '62b5aeefb024b10b05c45249': 'pedido',
      '5de7f78f0877674764cd8e6a': 'compras', '5d56ad1eb899ce1c9a5b7dd9': 'pendente', '5ce427567a87202429ae6763': 'comprado', '641084bce59aeafd6837c08d': 'aguard_chegada',
      '66a104358ac88901cb86e874': 'pendencia_merc', '6719019c1c0a1f7d29847ad2': 'material_chegou', '5ce560e02f454058063af969': 'fila_producao',
      '637be6c4a6b215035c0b1f62': 'em_producao', '6883d8dece1615bef7f86814': 'embalar', '5ce2ce6eb84c592beb6303ec': 'pronto', '5ce4002a2dac07420b74185a': 'expedicao',
      '5ce2cef3418ebd43855bc082': 'finalizado'
    } }
};
// Listas cujos cartões abertos são lidos (pedidos ainda não finalizados)
const READ_STAGES = new Set(['entrada', 'pagamento', 'pedido', 'compras', 'comprado', 'aguard_chegada', 'pendencia_merc', 'material_chegou', 'fila_producao', 'em_producao', 'pendente', 'embalar', 'pronto', 'pronto_cliente', 'expedicao']);

const STAGES = {
  entrada: { n: 'Pedido novo (e-mail)', g: 'pre', o: 1 }, pagamento: { n: 'Aguardando pagamento', g: 'pre', o: 2 }, pedido: { n: 'Pedido confirmado', g: 'pre', o: 3 },
  compras: { n: 'No compras', g: 'pre', o: 4 }, comprado: { n: 'Material comprado', g: 'pre', o: 5 }, aguard_chegada: { n: 'Estoque: aguardando chegar', g: 'pre', o: 6 },
  pendencia_merc: { n: 'Pendência de mercadoria', g: 'pre', o: 6.5 }, material_chegou: { n: 'Estoque: material chegou/separado', g: 'casa', o: 7 },
  fila_producao: { n: 'Aguardando produção', g: 'casa', o: 8 }, em_producao: { n: 'Em produção', g: 'prod', o: 9 }, pendente: { n: 'Pendente', g: 'bloq', o: null },
  embalar: { n: 'Pronto produção: aguardando embalar', g: 'concl', o: 10 }, pronto: { n: 'Pedido pronto', g: 'concl', o: 11 }, pronto_cliente: { n: 'Pronto: aguardando retorno do cliente', g: 'concl', o: 12 },
  expedicao: { n: 'Expedição: entrega/retirada/envio', g: 'concl', o: 13 }, finalizado: { n: 'Finalizado', g: 'fim', o: 14 },
  cancelado: { n: 'Cancelado', g: 'canc', o: null }, fora: { n: 'Fora do fluxo', g: 'fora', o: null }, painel: { n: 'Painel/índice', g: 'fora', o: null }, desconhecida: { n: 'Lista desconhecida', g: 'fora', o: null }
};
const GROUPS = {
  pre: 'Antes do material (comercial, compras, chegada)', casa: 'Material na empresa, produção não iniciada', prod: 'Em produção', bloq: 'Pendente',
  concl: 'Produção concluída, aguardando expedição/entrega', fim: 'Finalizado', canc: 'Cancelado', fora: 'Fora do fluxo'
};
const OPEN_G = new Set(['pre', 'casa', 'prod', 'bloq']);
const stageOf = (bk, listId) => BOARDS[bk].lists[oid(listId)] || 'desconhecida';

const SECTORS = [
  { k: 'LASER', n: 'Laser', re: /LASER/ },
  { k: 'SILKCIL', n: 'Silk cilíndrico', re: /SILK\s*RYAN|CILINDR/ },
  { k: 'SILK', n: 'Silk screen', re: /SILK|SERIGRAF/ },
  { k: 'DTFUV', n: 'DTF UV', re: /DTF\s*-?\s*UV/ },
  { k: 'DTFTX', n: 'DTF têxtil', re: /DTF\s*-?\s*TEXTIL/ },
  { k: 'UV', n: 'Digital UV', re: /DIGITAL\s*-?\s*UV|IMPRESSAO\s+UV/ },
  { k: 'SUB', n: 'Sublimação', re: /SUBLIMA/ },
  { k: 'TRF', n: 'Transfer', re: /TRANSFER/ },
  { k: 'ADS', n: 'Adesivo sem resina', re: /ADESIVO\s*-?\s*SEM\s*RESINA/ },
  { k: 'RES', n: 'Resinado', re: /RESIN/ },
  { k: 'TAMPO', n: 'Tampografia', re: /TAMPOGRAF/ },
  { k: 'BORD', n: 'Bordado', re: /BORDAD/ },
  { k: 'TERC', n: 'Terceirizado', re: /TERCEIRIZ/ },
  { k: 'SEMGRAV', n: 'Sem gravação', re: /SEM\s*GRAVA/ }
];
const SECTOR_N = Object.fromEntries(SECTORS.map(s => [s.k, s.n]));
SECTOR_N.ND = 'Setor não identificado';
function sectorsFrom(texts) {
  const out = [];
  for (const t of texts) { const u = norm(t); for (const s of SECTORS) { if (s.re.test(u) && !out.includes(s.k)) { if (s.k === 'RES' && /SEM\s*RESINA/.test(u)) continue; if (s.k === 'SILK' && /SILK\s*RYAN/.test(u) && !/SILK\s*SCREEN/.test(u)) continue; out.push(s.k); } } }
  return out;
}

function parseName(name) {
  let s = String(name || '');
  const rmb = /\bRMB\b/i.test(s);
  s = s.replace(/\*+\s*RMB\s*\*+/ig, ' ').replace(/\bRMB\b/ig, ' ').replace(/\*+/g, ' ').replace(/\s+/g, ' ').trim();
  s = s.replace(/^PEDIDO\s*/i, '');
  const m = s.match(/^((?:\d{3,6}\s*(?:\/|&|,|\be\b|\s)\s*)*\d{3,6})(?!\d)/i);
  const nums = m ? m[1].match(/\d{3,6}/g) : [];
  let rest = s.slice(m ? m[0].length : 0).replace(/^[\s\-–:.]+/, '').trim();
  const parts = rest.split(/\s*[-–]\s*/).map(x => x.trim()).filter(Boolean);
  let cliente = rest, vend = '';
  if (parts.length >= 2) { const last = parts[parts.length - 1]; if (last.length <= 22 && last.split(/\s+/).length <= 3 && !/\d{3}/.test(last)) { vend = last; cliente = parts.slice(0, -1).join(' - '); } }
  vend = vend.replace(/[()]/g, '').trim();
  vend = vend.replace(/\b(FORTUNE|EVOLUTE|BNI|URGENTE)\b/ig, ' ').replace(/[\/|]+/g, ' ').replace(/\s+/g, ' ').trim();
  if (/^jullia$/i.test(vend)) vend = 'Júllia';
  vend = vend ? vend.toLowerCase().replace(/(^|\s)\S/g, c => c.toUpperCase()) : '';
  return { nums, cliente: cliente || '(sem cliente no título)', vend, rmb };
}

function parseDesc(desc) {
  const lines = String(desc || '').replace(/\\\*/g, '*').replace(/\*\*/g, '').split(/\n+/);
  let qtd = 0, n = 0, partialDone = false; const prods = [];
  for (let l of lines) {
    const m = l.match(/^\s*[-*•]?\s*(\d{1,6})\s*(?:un\.?|unid\.?|p[cç]s?\.?)?\s*[-xX]?\s*([A-Za-zÀ-ú].{2,})$/);
    if (!m) continue;
    const q = parseInt(m[1], 10); if (!(q > 0) || q > 200000) continue;
    qtd += q; n++;
    let p = m[2].split(/\s+-\s+/)[0].replace(/\*+/g, '').trim();
    if (/PRONTO|FOI FEITO|ENTREGUE/i.test(l)) partialDone = true;
    if (prods.length < 6) prods.push(q + ' ' + p.slice(0, 60));
  }
  return { qtd: n ? qtd : null, itens: n, prods, partialDone };
}

function materialOf(c) {
  const ev = []; let rec = false, parc = false, nao = false, avaria = false;
  const cf = norm(c.cf.Material || c.cf.MATERIAL || '');
  if (cf) {
    ev.push('Campo Material: ' + (c.cf.Material || c.cf.MATERIAL));
    if (/CHEGOU PARCIAL|COMPRADO PARCIAL/.test(cf)) parc = true;
    else if (/^CHEGOU$|ESTOQUE|DO CLIENTE/.test(cf)) rec = true;
    else if (/NAO CHEGOU|^COMPRADO$|EM FALTA|PRODUCAO FORNECEDOR/.test(cf)) nao = true;
    if (/AVARIA/.test(cf)) avaria = true;
  }
  for (const l of c.labels) {
    const u = norm(l);
    if (/CHEGOU PARCIAL|COMPRADO PARCIAL/.test(u)) { parc = true; ev.push('Etiqueta ' + l); }
    else if (/MATERIAL.?CHEGOU|TEM O MATERIAL|MATERIAL.?ESTOQUE|MATERIAL SEPARADO EM ESTOQUE|MATERIAL.*CLIENTE/.test(u) && !/NAO|DIFERENTE/.test(u)) { rec = true; ev.push('Etiqueta ' + l); }
    else if (/NAO CHEGOU|NAO TEM MATERIAL|AGUARDANDO FORNECEDOR|AGUARDANDO ESTOQUE NO FORNECEDOR/.test(u)) { nao = true; ev.push('Etiqueta ' + l); }
    else if (/CHEGOU DIFERENTE/.test(u)) { avaria = true; ev.push('Etiqueta ' + l); }
  }
  const g = STAGES[c.stage].g;
  const listEv = (g === 'casa' || g === 'prod' || g === 'concl');
  if (c.chegada) ev.push('Entrou em "' + c.chegadaLista + '" em ' + fmtDT(c.chegada) + (c.chegadaPor ? ' (' + c.chegadaPor + ')' : ''));
  else if (listEv) ev.push('Está na lista "' + c.lista + '"');
  let st;
  if (parc) st = 'parcial';
  else if (avaria) st = 'avaria';
  else if ((rec || listEv || c.chegada) && nao) st = 'ambiguo';
  else if (rec || listEv || c.chegada) st = 'recebido';
  else if (nao) st = 'nao';
  else st = g === 'pre' ? 'nao_inf' : 'sem_info';
  // material marcado como recebido em campo/etiqueta, mas cartão ainda numa lista anterior ao estoque
  if (st === 'recebido' && g === 'pre' && !listEv) st = 'ambiguo_lista';
  return { st, ev };
}
// origem do material: estoque próprio, compra recebida (transportadora/fornecedor), do cliente, ou sem registro
function origemOf(c) {
  const cf = norm(c.cf.Material || c.cf.MATERIAL || ''); const ls = c.labels.map(norm);
  if (/DO CLIENTE/.test(cf) || ls.some(l => /MATERIAL.*CLIENTE|DO CLIENTE/.test(l))) return { k: 'cliente', ev: /DO CLIENTE/.test(cf) ? 'campo Material' : 'etiqueta' };
  if (/ESTOQUE/.test(cf) || ls.some(l => /MATERIAL.?ESTOQUE|SEPARADO EM ESTOQUE|^ESTOQUE$/.test(l))) return { k: 'estoque', ev: /ESTOQUE/.test(cf) ? 'campo Material' : 'etiqueta' };
  const comprou = c.moves.some(m => ['comprado', 'aguard_chegada', 'pendencia_merc'].includes(m.to)) || ['comprado', 'aguard_chegada', 'pendencia_merc'].includes(c.chegadaDe);
  if (comprou) return { k: 'transp', ev: 'passou por compra/aguardando chegar' };
  if (/^CHEGOU$|CHEGOU PARCIAL/.test(cf) || ls.some(l => /MATERIAL.?CHEGOU/.test(l))) return { k: 'transp', ev: /CHEGOU/.test(cf) ? 'campo Material = Chegou' : 'etiqueta Material chegou' };
  if (c.chegada && ['entrada', 'pagamento', 'pedido'].includes(c.chegadaDe)) return { k: 'estoque', ev: 'foi direto do pedido para o estoque, sem passar por compras', prov: true };
  return { k: 'nd', ev: 'sem registro de origem' };
}
// previsão de chegada do material escrita em comentário ou descrição ("PREVISAO DE CHEGADA DIA 03-12", "Previsao de chegada em 11/12/26")
function prevChegadaOf(c, now, ate) {
  // ate: só considera o que foi escrito até esse instante (para comparar a previsão com a chegada real)
  const src = [...c.comments.filter(x => ate == null || x.t <= ate).reverse().map(x => ({ t: x.t, s: x.txt })), { t: c.created, s: c.desc }];
  const re = /PREVIS[AÃ]O\s+(?:DE\s+)?(?:CHEGADA|ENTREGA\s+DO\s+FORNECEDOR|DE\s+REPOSI[CÇ][AÃ]O)\s*(?:DIA|EM|PARA|:|-)?\s*(\d{1,2})\s*[\/\-.]\s*(\d{1,2})(?:\s*[\/\-.]\s*(\d{2,4}))?/i;
  const nowY = new Date(now - OFF).getUTCFullYear();
  for (const x of src) {
    const m = String(x.s || '').match(re); if (!m) continue;
    const d = +m[1], mo = +m[2]; if (d < 1 || d > 31 || mo < 1 || mo > 12) continue;
    let y = m[3] ? +m[3] : new Date(x.t - OFF).getUTCFullYear(); if (y < 100) y += 2000;
    if (!m[3] && mo < new Date(x.t - OFF).getUTCMonth() + 1 - 6) y++;
    if (y < nowY - 1 || y > nowY + 1) continue;
    return { day: dayN(Date.UTC(y, mo - 1, d) + OFF + 12 * 3600e3), em: x.t, txt: m[0] };
  }
  return null;
}
// situação do transporte do material comprado: campo STE + comentário mais recente sobre fornecedor/transportadora.
// Ordem de avanço: no fornecedor (1) → aguardando coleta (2) → coletado/em trânsito (3) → consta entregue (4). "Em falta" vale à parte.
const LOG_N = { falta: 'Em falta no fornecedor', fornecedor: 'No fornecedor (separação/produção)', aguard_coleta: 'Aguardando a transportadora coletar', coletado: 'Coletado / em trânsito', entregue: 'Consta como entregue (conferir no estoque)', '': 'Sem informação de transporte' };
const LOG_RANK = { fornecedor: 1, aguard_coleta: 2, coletado: 3, entregue: 4 };
function logTxt(u) {
  if (/EM FALTA|FALTA NO FORNECEDOR|SEM ESTOQUE NO FORNECEDOR|FORNECEDOR SEM ESTOQUE/.test(u)) return 'falta';
  if (/CONSTA COMO ENTREGUE|CONSTA ENTREGUE|RASTREIO.*ENTREGUE/.test(u)) return 'entregue';
  if (/AGUARDANDO\s+(?:A\s+)?(?:TRANSPORTADORA|COLETA)|AGUARDANDO\s+COLETAR/.test(u)) return 'aguard_coleta';
  if (/TRANSPORTADORA\s+(?:JA\s+)?(?:COLETOU|RETIROU|BUSCOU|PEGOU)|MATERIAL\s+COLETADO|\bCOLETAD[OA]S?\b|EM\s+TRANSITO|SAIU\s+PARA\s+ENTREGA|DESPACHAD|\bPOSTAD[OA]/.test(u)) return 'coletado';
  if (/EM\s+SEPARACAO|MATERIAL\s+EM\s+PRODUCAO|EM\s+PRODUCAO\s+NO\s+FORNECEDOR|FORNECEDOR\s+(?:PRODUZINDO|SEPARANDO)|ACOMPANHANDO/.test(u)) return 'fornecedor';
  return '';
}
function logistOf(c) {
  const ste = c.cf.STE || c.cf.Ste || '';
  const cfK = ste ? logTxt(norm(ste)) : (/EM FALTA/.test(norm(c.cf.Material || '')) ? 'falta' : '');
  let com = null;
  for (let i = c.comments.length - 1; i >= 0; i--) { const k = logTxt(norm(c.comments[i].txt)); if (k) { com = { k, t: c.comments[i].t, by: c.comments[i].by, txt: c.comments[i].txt }; break; } }
  if (com && com.k === 'falta') return { k: 'falta', fonte: 'comentário de ' + fmtDT(com.t), txt: com.txt, t: com.t };
  const rc = LOG_RANK[cfK] || 0, rm = com ? (LOG_RANK[com.k] || 0) : 0;
  if (!cfK && !com) return { k: '', fonte: '', txt: '' };
  if (cfK === 'falta' && rm < 3) return { k: 'falta', fonte: 'campo ' + (ste ? 'STE' : 'Material'), txt: ste || c.cf.Material };
  if (rm >= rc && com) return { k: com.k, fonte: 'comentário de ' + fmtDT(com.t), txt: com.txt, t: com.t };
  return { k: cfK, fonte: 'campo STE', txt: ste };
}
// passagens pela lista "Em produção": entrada (início) e saída (fim) de cada vez que o cartão esteve lá
function producoesOf(c) {
  const out = []; let cur = null;
  for (const m of c.moves) {
    if (m.to === 'em_producao' && m.from !== 'em_producao') { cur = { ini: m.t, porIni: m.by, de: m.from, fim: null }; out.push(cur); }
    else if (m.from === 'em_producao' && m.to !== 'em_producao' && cur && cur.fim == null) { cur.fim = m.t; cur.porFim = m.by; cur.para = m.to; cur = null; }
  }
  return out;
}
// passagens por etapas (lista a lista): quando entrou, quando saiu e para onde foi
const ETAPAS_T = ['material_chegou', 'fila_producao', 'em_producao', 'embalar'];
function etapasOf(c, stages) {
  stages = stages || ETAPAS_T; const out = []; const cur = {};
  for (const m of c.moves) {
    if (m.from !== m.to && cur[m.from] && cur[m.from].fim == null) { const x = cur[m.from]; x.fim = m.t; x.porFim = m.by; x.para = m.to; cur[m.from] = null; }
    if (stages.includes(m.to) && m.from !== m.to) { const x = { st: m.to, ini: m.t, porIni: m.by, de: m.from, fim: null, para: null }; out.push(x); cur[m.to] = x; }
  }
  return out;
}
// horas úteis entre dois instantes: 7h às 18h (Brasília), dias úteis
function horasUteis(a, b) {
  if (!(b > a)) return 0; let h = 0;
  for (let d = dayN(a); d <= dayN(b); d++) { if (!isBD(d)) continue; const s = dayStart(d); const ini = Math.max(a, s + 7 * 36e5), fim = Math.min(b, s + 18 * 36e5); if (fim > ini) h += (fim - ini) / 36e5; }
  return h;
}
const hourBR = t => new Date(t - OFF).getUTCHours() + new Date(t - OFF).getUTCMinutes() / 60;
const turnoOf = t => { const h = hourBR(t); return h < 7 || h >= 18 ? 'fora' : h < 12 ? 'manha' : 'tarde'; };
const TURNO_N = { manha: 'Manhã (7h às 12h)', tarde: 'Tarde (12h às 18h)', fora: 'Fora do horário (antes das 7h ou depois das 18h)' };
// leitura dos comentários: o que eles dizem sobre o pedido (pronto, saiu, pago, pendência). É evidência, não certeza.
const COM_RE = {
  neg: /\bNAO\s+(?:FOI\s+|ESTA\s+|FICOU\s+|FICA\s+|SERA\s+)?(?:PRONTO|FEITO|ENTREGUE|PAGO|GRAVAD|PRODUZID|ENVIAD|RETIRAD)|AINDA\s+NAO|\bFALTA|\bFALTAM\b|REFAZER|REFAZENDO|\bERRO\b|ERRAD|PROBLEMA|DEFEITO|AVARIA/,
  entregue: /\bENTREGUE|\bENTREGAMOS|FOI\s+ENTREGUE|ENTREGA\s+(?:FEITA|REALIZADA|OK)/,
  retirado: /\bRETIRAD[OA]S?\b|\bRETIROU\b|CLIENTE\s+(?:VEIO\s+)?BUSCOU|\bBUSCOU\b/,
  enviado: /\bENVIAD[OA]S?\b|DESPACHAD|POSTAD[OA]|\bSEDEX\b|\bCOLETAD[OA]|TRANSPORTADORA\s+(?:COLETOU|RETIROU|BUSCOU)|RASTREIO|CODIGO\s+DE\s+RASTREIO/,
  pago: /\bPAGO\b|\bPAGA\b|PAGAMENTO\s+(?:CONFIRMADO|REALIZADO|OK|FEITO|RECEBIDO|EFETUADO)|PIX\s+(?:RECEBIDO|CAIU|CONFIRMADO)|COMPROVANTE|\bQUITAD/,
  pronto: /\bPRONTOS?\b|\bPRONTAS?\b|\bFEITOS?\b|FINALIZAD|PRODUZID|GRAVAD[OA]S?\b|CONCLUID|TERMINAD|\bEMBALAD/,
  parcial: /PARCIAL|\bMETADE\b|\bPARTE\b|FALTA[MN]?\s+\d/,
  // logística do MATERIAL (compras, fornecedor, transportadora, estoque): não é saída do pedido para o cliente
  logist: /\bNF\b|NOTA\s+FISCAL|FORNECEDOR|TRANSPORTADORA|SAIDA\s+DA\s+UNIDADE|\bUNIDADE\s+[A-Z]|PREVISAO\s+DE\s+(?:CHEGADA|SAIDA)|\bCHEGOU\b|\bCAIXAS?\b|MERCADORIA|MATERIAL\s+(?:COMPRADO|CONFIRMADO|CHEGOU|ENTREGUE|RECEBIDO)/
};
function comentOf(c) {
  const out = { pronto: null, saida: null, pago: null, pend: null, n: c.comments.length };
  for (let i = c.comments.length - 1; i >= 0; i--) {
    const x = c.comments[i]; const u = norm(x.txt); if (!u.trim()) continue;
    const ev = { t: x.t, by: x.by, txt: x.txt };
    const neg = COM_RE.neg.test(u);
    if (neg) { if (!out.pend) out.pend = ev; continue; }
    const logist = COM_RE.logist.test(u);
    if (!out.saida && !logist) { const tipo = COM_RE.entregue.test(u) ? 'entregue' : COM_RE.retirado.test(u) ? 'retirado' : COM_RE.enviado.test(u) ? 'enviado' : ''; if (tipo) out.saida = Object.assign({ tipo }, ev); }
    if (!out.pago && COM_RE.pago.test(u)) out.pago = ev;
    // "FEITO: KAIQUE - 50 CAMISETAS - DTF" é registro de uma parte do trabalho, não diz que o pedido inteiro está pronto
    const registro = /(^|\n)\s*FEIT[OA]S?\s*:/.test(u) && !/PRONTO|TUDO|FINALIZ|CONCLUID|COMPLET/.test(u);
    if (!out.pronto && !registro && !logist && COM_RE.pronto.test(u)) out.pronto = Object.assign({ parcial: COM_RE.parcial.test(u) }, ev);
  }
  // o que o comentário mais recente e relevante indica
  const ult = [out.saida && { k: 'saiu', e: out.saida }, out.pronto && !out.pronto.parcial && { k: 'pronto', e: out.pronto }, out.pronto && out.pronto.parcial && { k: 'parcial', e: out.pronto }, out.pend && { k: 'pendencia', e: out.pend }].filter(Boolean).sort((a, b) => b.e.t - a.e.t)[0];
  out.sit = ult ? ult.k : ''; out.ev = ult ? ult.e : null;
  return out;
}
const COM_N = { saiu: 'Comentário diz que saiu (entregue/retirado/enviado)', pronto: 'Comentário diz que está pronto/feito', parcial: 'Comentário fala em pronto parcial', pendencia: 'Comentário aponta pendência', '': 'Sem comentário conclusivo' };
const SAIDA_N = { entregue: 'Entregue', retirado: 'Retirado pelo cliente', enviado: 'Enviado', finalizado: 'Finalizado no Trello', arquivado: 'Arquivado no Trello' };

function linksOf(c) { return (String(c.desc || '').match(/https?:\/\/[^\s)\]>"']+/g) || []).slice(0, 20); }
const ORIG_N = { estoque: 'Estoque próprio', transp: 'Chegou de fornecedor/transportadora', cliente: 'Material do cliente', nd: 'Origem não registrada' };
const MAT_N = { recebido: 'Recebido', parcial: 'Parcial', avaria: 'Avaria/divergente', ambiguo: 'Sinais contraditórios', ambiguo_lista: 'Consta recebido, mas lista anterior', nao: 'Não recebido', nao_inf: 'Sem registro (antes do estoque)', sem_info: 'Sem registro' };

function layoutOf(c) {
  const v = norm(c.cf.Layout || c.cf.LAYOUT || '');
  const ls = c.labels.map(norm);
  if (/INCORRETO/.test(v) || ls.some(l => /LAYOUT INCORRETO/.test(l))) return { st: 'pendente', txt: 'Layout incorreto' };
  if (/PENDENTE/.test(v) || ls.some(l => /LAYOUT.?PENDENTE/.test(l))) return { st: 'pendente', txt: 'Layout pendente' };
  if (ls.some(l => /APROVACAO/.test(l))) return { st: 'aprovacao', txt: 'Aguardando aprovação (foto/amostra)' };
  if (/PARCIAL/.test(v) || ls.some(l => /LAYOUT ANEXADO PARCIAL/.test(l))) return { st: 'parcial', txt: 'Layout parcial' };
  if (/ANEXADO|IMPRESSO|PASSADO|SEM GRAVACAO/.test(v)) return { st: 'ok', txt: 'Layout ' + (c.cf.Layout || c.cf.LAYOUT).toLowerCase() };
  if (ls.some(l => /LAYOUT.?(ANEXADO|IMPRESSO)/.test(l))) return { st: 'ok', txt: 'Layout anexado/impresso (etiqueta)' };
  return { st: 'sem_info', txt: 'Layout sem registro' };
}
function payOf(c) {
  const v = norm(c.cf.Pagamento || c.cf.PAGAMENTO || ''); const ls = c.labels.map(norm);
  if (/AGUARDANDO PAGAMENTO/.test(v) || ls.some(l => /NAO LIBERAR SEM PAGAMENTO|BOLETO NAO FOI PAGO|AGUARDANDO PAGAMENTO/.test(l))) return { block: true, txt: 'Pagamento pendente' };
  if (ls.some(l => /FALTA ACERTAR/.test(l))) return { block: false, txt: 'Pagamento: falta acertar' };
  return { block: false, txt: '' };
}
function blockOf(c) {
  const r = []; const ls = c.labels.map(norm);
  if (c.stage === 'pendente') r.push('Cartão na lista Pendente');
  if (c.stage === 'pendencia_merc') r.push('Pendência de mercadoria');
  for (const [re, t] of [[/^PENDENTE$|PEDIDO PENDENTE/, 'Etiqueta pendente'], [/AGUARDANDO FORNECEDOR/, 'Aguardando fornecedor'], [/VENDEDOR RESOLVENDO|AGUARDANDO VENDEDOR|FINANCEIRO AGUARDANDO VENDEDOR/, 'Aguardando vendedor'], [/AGUARDANDO OUTRO PEDIDO/, 'Aguardando outro pedido'], [/PEDIDO TEM QUE REFAZER/, 'Pedido tem que refazer'], [/AGUARDANDO RETORNO/, 'Aguardando retorno']])
    if (ls.some(l => re.test(l))) r.push(t);
  const m = norm(c.cf.Material || c.cf.MATERIAL || '');
  if (/EM FALTA/.test(m)) r.push('Material em falta no fornecedor');
  if (/AVARIA/.test(m)) r.push('Material com avaria');
  return r;
}

function fmtD(t) { if (t == null) return '—'; const d = new Date(t - OFF); return String(d.getUTCDate()).padStart(2, '0') + '/' + String(d.getUTCMonth() + 1).padStart(2, '0'); }
function fmtDY(t) { if (t == null) return '—'; const d = new Date(t - OFF); return fmtD(t) + '/' + d.getUTCFullYear(); }
function fmtDT(t) { if (t == null) return '—'; const d = new Date(t - OFF); return fmtD(t) + ' ' + String(d.getUTCHours()).padStart(2, '0') + 'h' + String(d.getUTCMinutes()).padStart(2, '0'); }
const median = a => { if (!a.length) return null; const s = [...a].sort((x, y) => x - y); const m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const pct = (a, p) => { if (!a.length) return null; const s = [...a].sort((x, y) => x - y); const i = Math.min(s.length - 1, Math.ceil(p * s.length) - 1); return s[Math.max(0, i)]; };

function motiveCat(txt) {
  const u = norm(txt);
  if (/MATERIA|FORNECEDOR|CHEG|ESTOQUE|COMPRA|MERCADORIA|TRANSPORTADORA|FRETE/.test(u)) return 'Material/fornecedor';
  if (/LAYOUT|ARTE|APROVA|AMOSTRA|LOGO|ARQUIVO/.test(u)) return 'Arte/aprovação';
  if (/PAGAMENTO|PAGO|BOLETO|PIX|FINANCEIRO/.test(u)) return 'Pagamento';
  if (/CLIENTE (PEDIU|SOLICITOU|ALTEROU|QUER|VAI)|A PEDIDO|ALTERA|ACRESCENT|REMARC|ADIOU|NOVA DATA/.test(u)) return 'Pedido do cliente';
  if (/PRODU|MAQUINA|GRAVA|LASER|SILK|REFAZ|DEFEITO|ERRO/.test(u)) return 'Produção/retrabalho';
  return 'Comentário sem categoria';
}

/* raw = { fetchedAt, windowDays, windowStart, boards: { FG: { open:[cards], cf:{id:{name:value}}, events:{move:[],due:[],create:[],close:[],comment:[]}, extra:{id:card} }, EV: {...} } } */
function build(raw, P) {
  P = Object.assign({ horizonDU: 3, paradoDU: 3, semAtualiz: 7, remarcMin: 2, proxDU: 3 }, P || {});
  const now = raw.fetchedAt, today = dayN(now), wStart = raw.windowStart;
  const cards = new Map();
  const mk = (bk, id) => {
    let c = cards.get(id);
    if (!c) { c = { id, bk, nome: '', url: '', lista: '', listId: '', stage: null, open: false, archived: false, due: null, dueComplete: false, start: null, lastAct: null, labels: [], members: [], desc: '', cf: {}, ev: [], dues: [], comments: [], moves: [], closedAt: null, created: tsOfId(id), enriched: false }; cards.set(id, c); }
    return c;
  };
  const fill = (c, card, isOpen) => {
    c.nome = card.name || c.nome; c.url = card.url || card.webUrl || c.url; c.desc = card.desc || c.desc || '';
    c.labels = (card.labels || []).map(l => l.name).filter(Boolean); c.members = (card.members || []).map(m => m.fullName);
    c.due = card.due ? Date.parse(card.due) : null; c.dueComplete = !!card.dueComplete; c.start = card.startedAt ? Date.parse(card.startedAt) : null;
    c.lastAct = card.lastActivityAt ? Date.parse(card.lastActivityAt) : c.lastAct;
    if (card.list) { c.listId = oid(card.list.id); c.lista = card.list.name; }
    if (isOpen) { c.open = true; c.stage = stageOf(c.bk, c.listId); }
    else { c.archived = !!card.closed; }
    c.enriched = true;
  };
  const counts = { open: 0, archivedRead: 0, events: 0, cfRead: 0 };
  for (const bk of Object.keys(raw.boards)) {
    const B = raw.boards[bk];
    for (const card of B.open || []) { const c = mk(bk, oid(card.id)); fill(c, card, true); counts.open++; }
    for (const [id, card] of Object.entries(B.extra || {})) { const c = mk(bk, id); if (!c.open) { fill(c, card, false); counts.archivedRead++; } }
    for (const [id, f] of Object.entries(B.cf || {})) { const c = cards.get(id); if (c) { c.cf = f; counts.cfRead++; } }
    const E = B.events || {};
    const touch = (e) => { const c = mk(bk, oid(e.card && e.card.id)); if (!c.nome && e.card) { c.nome = e.card.name; c.url = e.card.url; } return c; };
    for (const e of E.move || []) { const c = touch(e); const t = Date.parse(e.date); c.moves.push({ t, from: stageOf(bk, e.listBefore && e.listBefore.id), to: stageOf(bk, e.listAfter && e.listAfter.id), fromN: e.listBefore && e.listBefore.name, toN: e.listAfter && e.listAfter.name, toId: oid(e.listAfter && e.listAfter.id), by: e.creator && e.creator.fullName }); counts.events++; }
    for (const e of E.due || []) { const c = touch(e); c.dues.push({ t: Date.parse(e.date), due: e.dueDate ? Date.parse(e.dueDate) : null, by: e.creator && e.creator.fullName }); counts.events++; }
    for (const e of E.create || []) { const c = touch(e); c.createdEv = Date.parse(e.date); counts.events++; }
    for (const e of E.close || []) { const c = touch(e); const t = Date.parse(e.date); if (!c.closedAt || t > c.closedAt) c.closedAt = t; counts.events++; }
    const vistos = new Set();
    for (const e of E.comment || []) { vistos.add(oid(e.id)); const c = touch(e); c.comments.push({ t: Date.parse(e.date), txt: String(e.commentText || '').slice(0, 2000), by: e.creator && e.creator.fullName }); counts.events++; }
    // comentários antigos (antes da janela) dos cartões abertos, lidos cartão a cartão
    for (const [id, ca] of Object.entries(B.comAntigos || {})) { const c = cards.get(id); if (!c) continue; for (const e of (ca && ca.lista) || []) { if (vistos.has(e.id)) continue; vistos.add(e.id); c.comments.push({ t: Date.parse(e.date), txt: String(e.txt || '').slice(0, 2000), by: e.by }); counts.comAntigos = (counts.comAntigos || 0) + 1; } }
  }
  const out = []; const ignorados = [];
  for (const c of cards.values()) {
    c.moves.sort((a, b) => a.t - b.t); c.dues.sort((a, b) => a.t - b.t); c.comments.sort((a, b) => a.t - b.t);
    const pn = parseName(c.nome); c.nums = pn.nums; c.cliente = pn.cliente; c.vend = pn.vend;
    if (!c.stage) { const lm = c.moves[c.moves.length - 1]; c.stage = lm ? lm.to : 'desconhecida'; if (lm) { c.lista = lm.toN; c.listId = lm.toId; } }
    if (!c.open && c.stage !== 'finalizado' && !c.closedAt && !c.enriched) c.stage = c.stage || 'desconhecida';
    c.g = (STAGES[c.stage] || STAGES.desconhecida).g;
    // sem número de pedido no título = cartão de aviso, instrução ou divisória (ex.: "PRODUÇÃO EM ANDAMENTO",
    // "ESSA COLUNA FOI CRIADA..."): não entra nas contas, mas fica listado na Conferência para ninguém sumir sem aviso
    if (!c.nums.length) { if (c.open) ignorados.push({ id: c.id, bk: c.bk, nome: c.nome, lista: c.lista, listId: c.listId, url: c.url }); continue; }
    c.empresa = c.bk === 'EV' ? 'Evolute' : ((pn.rmb || /RMB/i.test(c.cf.Empresa || '')) ? 'RMB' : 'Fortune');
    c.histOk = c.created >= wStart;
    // marcos a partir das movimentações
    const grpOf = s => (STAGES[s] || STAGES.desconhecida).g;
    let lastInto = null;
    for (const m of c.moves) {
      const gt = grpOf(m.to), gf = grpOf(m.from);
      if (!c.chegada && (gt === 'casa' || gt === 'prod' || gt === 'concl') && (gf === 'pre' || gf === 'bloq')) { c.chegada = m.t; c.chegadaLista = m.toN; c.chegadaPor = m.by; c.chegadaDe = m.from; }
      if (m.to === 'material_chegou' && !c.chegada) { c.chegada = m.t; c.chegadaLista = m.toN; c.chegadaPor = m.by; c.chegadaDe = m.from; }
      if (m.to === 'material_chegou' && m.from !== 'material_chegou') (c.entrouChegou = c.entrouChegou || []).push(m);
      if (m.to === 'fila_producao') c.liberado = m.t;
      if (m.to === 'em_producao') c.inicio = m.t;
      // dois marcos (Ronaldo, 15/12): PRONTO PRODUÇÃO (c.concl) = 1ª entrada em "Pedido pronto - aguardando embalar" ou qualquer lista depois
      // (inclusive direto para Finalizados): é o que mede os operadores. PRONTO TOTAL (c.embalado) = 1ª entrada em "Pedidos prontos" ou depois.
      if (!c.concl && (gt === 'concl' || gt === 'fim') && gf !== 'concl' && gf !== 'fim' && gf !== 'canc') { c.concl = m.t; }
      if (!c.embalado && (gt === 'concl' || gt === 'fim') && m.to !== 'embalar' && (m.from === 'embalar' || (gf !== 'concl' && gf !== 'fim')) && gf !== 'canc') { c.embalado = m.t; c.embaladoPor = m.by; }
      if (m.to === 'finalizado' && !c.fim) c.fim = m.t;
      if (m.toId === c.listId) lastInto = m.t;
      const of = (STAGES[m.from] || {}).o, ot = (STAGES[m.to] || {}).o;
      if (of != null && ot != null && ot < of && (gf === 'prod' || gf === 'concl' || gf === 'fim' || (gf === 'casa' && gt === 'pre'))) { (c.retornos = c.retornos || []).push(m); }
    }
    if (c.concl && c.retornos && c.retornos.some(r => r.t > c.concl)) c.reaberto = true;
    // entrada na lista atual: movimento lido; senão, a data de criação se o cartão nasceu dentro da janela e nunca mudou de lista;
    // senão, a leitura do histórico do próprio cartão (raw.boards[bk].entradas), feita só para esses casos
    if (lastInto == null && !c.moves.length && c.open && c.created >= wStart) lastInto = c.createdEv || c.created;
    const en = c.open && raw.boards[c.bk] && raw.boards[c.bk].entradas && raw.boards[c.bk].entradas[c.id];
    if (lastInto == null && en && en.list === c.listId && en.t) lastInto = en.t;
    c.stageSince = lastInto; // null = entrou antes da janela de histórico e não foi possível conferir
    c.stageSinceMin = lastInto || Math.max(wStart, c.created);
    const sp = parseDesc(c.desc); c.qtd = sp.qtd; c.itens = sp.itens; c.prods = sp.prods; c.partialDone = sp.partialDone;
    const cfSect = Object.entries(c.cf).filter(([k, v]) => v === true || v === 'true').map(([k]) => k);
    let sec = sectorsFrom(cfSect), fonte = sec.length ? 'campo' : '';
    const sl = sectorsFrom(c.labels); for (const s of sl) if (!sec.includes(s)) sec.push(s); if (!fonte && sl.length) fonte = 'etiqueta';
    if (!sec.length) { sec = sectorsFrom([c.desc]); if (sec.length) fonte = 'descrição'; }
    c.setores = sec.length ? sec : ['ND']; c.setorFonte = fonte || 'nenhuma';
    c.ops = c.setores.filter(s => s !== 'ND' && s !== 'SEMGRAV').length || 1;
    c.mat = materialOf(c); c.lay = layoutOf(c); c.pay = payOf(c); c.bloq = blockOf(c); c.origem = origemOf(c); c.prevCheg = prevChegadaOf(c, now); c.logist = logistOf(c); c.producoes = producoesOf(c);
    { const cfv = k => { for (const [n, v] of Object.entries(c.cf)) if (norm(n).trim() === k && v && v !== true && v !== 'true') return String(v).trim(); return ''; }; c.operador = cfv('OPERADOR'); c.ajudante = cfv('AJUDANTE'); const todos = re => Object.entries(c.cf).filter(([n, v]) => re.test(norm(n)) && v && v !== true && v !== 'true').map(([, v]) => String(v).trim()).join(', '); c.operador = todos(/OPERADOR/) || c.operador; c.ajudante = todos(/AJUDANTE/) || c.ajudante; }
    // previsão que existia antes do material chegar, para medir se as previsões costumam se cumprir
    if (c.chegada) { const pv = prevChegadaOf(c, now, c.chegada); if (pv && pv.day >= dayN(c.created) - 1) { const cd = dayN(c.chegada); c.prevHist = { day: pv.day, chegou: cd, atrasoDU: cd > pv.day ? bdBetween(dayStart(pv.day) + 12 * 3600e3, c.chegada) : 0, antes: cd < pv.day, txt: pv.txt }; } } c.links = linksOf(c); c.coment = comentOf(c);
    // auditoria de prazos
    const D = c.dues; const ch = [];
    let first = null, firstKnown = false;
    if (D.length) {
      if (c.histOk) { first = D[0].due; firstKnown = true; } else { first = D[0].due; firstKnown = false; }
      for (let i = 1; i < D.length; i++) {
        const prev = D[i - 1].due, nw = D[i].due; if (prev == null || nw == null || prev === nw) continue;
        const near = c.comments.filter(x => Math.abs(x.t - D[i].t) <= DAY).sort((a, b) => Math.abs(a.t - D[i].t) - Math.abs(b.t - D[i].t))[0];
        ch.push({ t: D[i].t, de: prev, para: nw, by: D[i].by, dias: Math.round((nw - prev) / DAY), aposVencer: D[i].t > prev, perto: prev > D[i].t && prev - D[i].t < 2 * DAY, motivo: near ? motiveCat(near.txt) : 'Não informado', motivoTxt: near ? near.txt : '' });
      }
    } else if (c.due != null && c.histOk) { first = c.due; firstKnown = true; }
    c.firstDue = first; c.firstKnown = firstKnown; c.mudancas = ch; c.nMud = ch.length; c.diasAdd = ch.reduce((s, x) => s + x.dias, 0);
    c.prorrogVencido = ch.some(x => x.aposVencer && x.dias > 0);
    c.prevDue = ch.length ? ch[ch.length - 1].de : null;
    // prazo vigente na conclusão
    const dueAt = t => { let v = null, seen = false; for (const d of D) { if (d.t <= t) { v = d.due; seen = true; } } if (!seen) { if (!D.length) return c.due; if (c.histOk) return null; return D[0].due; } return v; };
    if (c.concl) { c.dueConcl = dueAt(c.concl); }
    if (c.fim) { c.dueFim = dueAt(c.fim); }
    out.push(c);
  }
  const all = out;
  const open = all.filter(c => c.open && OPEN_G.has(c.g));
  // situação atual
  const horizon = addBD(today, P.horizonDU);
  for (const c of all) {
    c.dueDay = c.due != null ? dayN(c.due) : null;
    c.vencido = c.open && OPEN_G.has(c.g) && c.due != null && !c.dueComplete && c.dueDay < today; // atrasado só depois que o dia do prazo acabou (horário de Brasília)
    c.diasAtraso = c.vencido ? bdBetween(c.due, now) : 0;
    c.venceHoje = c.open && OPEN_G.has(c.g) && c.dueDay === today && !c.vencido;
    c.venceLogo = c.open && OPEN_G.has(c.g) && c.dueDay != null && c.dueDay > today && c.dueDay <= horizon;
    c.situPrazo = c.due == null ? 'sem' : c.vencido ? 'vencido' : c.venceHoje ? 'hoje' : c.venceLogo ? 'logo' : (c.dueComplete ? 'concluido' : 'ok');
    c.esperaDU = c.open ? bdBetween(c.stageSinceMin, now) : null;
    c.semAtualizDias = c.lastAct ? Math.floor((now - c.lastAct) / DAY) : null;
    c.pareceEmDiaMasPassou = c.open && OPEN_G.has(c.g) && c.firstDue != null && c.due != null && c.due > now && c.firstDue < now && c.firstDue < c.due;
    if (c.chegada) c.desdeChegadaDU = bdBetween(c.chegada, c.inicio && c.inicio > c.chegada ? c.inicio : now);
    if (c.liberado) c.desdeLiberadoDU = bdBetween(c.liberado, c.inicio && c.inicio > c.liberado ? c.inicio : now);
    // pronto x concluído (saída), cruzando lista do Trello e comentários
    const cm = c.coment; const desde = c.stageSinceMin || 0;
    const comNovo = cm.ev && cm.ev.t >= desde; // comentário feito depois que o cartão entrou na lista atual
    c.saida = null;
    if (c.stage === 'finalizado' || c.fim) c.saida = { tipo: cm.saida ? cm.saida.tipo : 'finalizado', t: c.fim || (cm.saida && cm.saida.t) || c.lastAct, fonte: 'lista' };
    else if (!c.open && c.closedAt && (c.concl || c.g === 'concl')) c.saida = { tipo: cm.saida ? cm.saida.tipo : 'arquivado', t: c.closedAt, fonte: 'arquivado' };
    else if (c.open && c.g === 'concl' && cm.sit === 'saiu' && comNovo) c.saida = { tipo: cm.saida.tipo, t: cm.saida.t, fonte: 'comentário' };
    c.pagoEv = cm.pago ? 'Comentário: "' + cm.pago.txt.slice(0, 80) + '"' : (/PAGO|QUITADO|RECEBIDO/.test(norm(c.cf.Pagamento || c.cf.PAGAMENTO || '')) ? 'Campo Pagamento: ' + (c.cf.Pagamento || c.cf.PAGAMENTO) : '');
    if (c.saida) c.status2 = 'concluido';
    else if (c.open && c.stage === 'embalar') c.status2 = 'embalar';
    else if (c.open && c.g === 'concl') c.status2 = 'pronto';
    else if (c.open && OPEN_G.has(c.g) && comNovo && (cm.sit === 'pronto' || (cm.sit === 'saiu' && c.g !== 'pre'))) c.status2 = 'feito_coment';
    else if (c.open && OPEN_G.has(c.g)) c.status2 = 'produzir';
    else c.status2 = '';
    // pronto aguardando o quê
    if (c.status2 === 'pronto') { const l = norm(c.lista); c.aguarda = c.stage === 'embalar' ? 'Embalar' : c.pay.block ? 'Pagamento' : /RETIR/.test(l) ? 'Retirada' : /ENVIO|ENVIAR|CORREIO|TRANSPORT/.test(l) ? 'Envio' : /ENTREG/.test(l) ? 'Entrega' : c.stage === 'pronto_cliente' ? 'Retorno do cliente' : 'Saída (entrega/retirada/envio)'; }
  }
  // fila "já está na empresa"
  for (const c of open) {
    const ms = c.mat.st; let q = null; const falta = [];
    if (c.g === 'prod') q = 'C';
    else if (c.g === 'casa' || c.g === 'bloq' || ms === 'recebido' || ms === 'parcial' || ms === 'ambiguo' || ms === 'ambiguo_lista' || ms === 'avaria') {
      if (c.lay.st !== 'ok') falta.push(c.lay.txt);
      if (ms === 'parcial') falta.push('Material chegou parcial');
      if (ms === 'avaria') falta.push('Material com avaria/divergente');
      if (c.pay.block) falta.push(c.pay.txt);
      for (const b of c.bloq) if (!falta.includes(b)) falta.push(b);
      if (ms === 'ambiguo' || ms === 'ambiguo_lista' || (ms === 'sem_info' && c.g === 'casa' && !c.chegada && c.stage !== 'material_chegou')) q = 'D';
      else if (ms === 'recebido' || ms === 'parcial' || ms === 'avaria' || c.g === 'casa') q = falta.length ? 'B' : (c.g === 'bloq' ? 'B' : 'A');
      else if (c.g === 'bloq') q = null;
    }
    c.fila = q; c.falta = falta;
    if (q === 'C') c.parado = c.esperaDU > P.paradoDU;
  }
  // furou fila: liberado e parado enquanto outro do mesmo setor liberado depois avançou (últimos 7 dias)
  const recentStart = {};
  for (const c of all) { if (c.inicio && c.inicio > now - 7 * DAY && c.liberado && c.liberado < c.inicio) for (const s of c.setores) (recentStart[s] = recentStart[s] || []).push(c); }
  for (const c of open) {
    if (c.stage !== 'fila_producao' || !c.liberado) continue;
    for (const s of c.setores) { const o = (recentStart[s] || []).filter(x => x.liberado > c.liberado && x.id !== c.id); if (o.length) { c.furado = { setor: s, por: o.slice(0, 3).map(x => (x.nums[0] || '') + ' ' + x.cliente) , n: o.length }; break; } }
  }
  // alertas por pedido
  const SEV = { critico: 4, alto: 3, medio: 2, baixo: 1 };
  for (const c of open) {
    const s = []; const add = (sev, cod, txt) => s.push({ sev, cod, txt });
    const setorTxt = c.setores.map(x => SECTOR_N[x]).join(', ');
    const matTxt = c.mat.st === 'recebido' ? 'material recebido' + (c.chegada ? ' há ' + bdBetween(c.chegada, now) + ' dias úteis' : '') : c.mat.st === 'parcial' ? 'material chegou parcial' : c.mat.st === 'nao' ? 'material ainda não recebido' : 'sem registro de chegada do material';
    if (c.vencido) add('critico', 'VENCIDO', 'Prazo venceu em ' + fmtD(c.due) + ' (há ' + c.diasAtraso + ' dias úteis); ' + matTxt + '; etapa: ' + STAGES[c.stage].n.toLowerCase());
    else if ((c.venceHoje || c.venceLogo) && c.g !== 'prod') {
      const quando = c.venceHoje ? 'hoje' : 'em ' + bdBetween(now, c.due) + ' dia(s) útil(eis) (' + fmtD(c.due) + ')';
      if (c.mat.st === 'recebido' || c.g === 'casa') add('alto', 'VENCE_SEM_INICIO', 'Entrega ' + quando + '; ' + matTxt + '; produção ainda não iniciada' + (c.lay.st !== 'ok' ? '; ' + c.lay.txt.toLowerCase() : ''));
      else add('alto', 'VENCE_SEM_MATERIAL', 'Entrega ' + quando + '; ' + matTxt + '; etapa: ' + STAGES[c.stage].n.toLowerCase());
    }
    if (c.g === 'casa' && c.esperaDU > P.paradoDU) add(c.venceLogo || c.venceHoje ? 'alto' : 'medio', 'PARADO_FILA', 'Na lista "' + c.lista + '" há ' + (c.stageSince ? c.esperaDU + ' dias úteis' : 'mais de ' + c.esperaDU + ' dias úteis (entrou antes do histórico lido)'));
    if ((c.g === 'prod' || c.stage === 'embalar') && c.esperaDU > P.paradoDU) add('medio', 'PARADO_PROD', (c.stage === 'embalar' ? 'Aguardando embalar há ' : 'Em produção há ') + (c.stageSince ? c.esperaDU : 'mais de ' + c.esperaDU) + ' dias úteis sem mudar de etapa');
    if (c.furado) add('medio', 'FURA_FILA', 'Liberado em ' + fmtD(c.liberado) + ' e ainda na fila; ' + c.furado.n + ' pedido(s) de ' + SECTOR_N[c.furado.setor] + ' liberados depois já começaram');
    if (c.retornos && c.retornos.length) add((c.venceLogo || c.venceHoje || c.vencido) ? 'alto' : 'baixo', 'RETORNO', 'Voltou de "' + c.retornos[c.retornos.length - 1].fromN + '" para "' + c.retornos[c.retornos.length - 1].toN + '" em ' + fmtD(c.retornos[c.retornos.length - 1].t));
    if (c.nMud >= P.remarcMin && c.mudancas.every(x => x.motivo === 'Não informado')) add('medio', 'REMARC', 'Prazo alterado ' + c.nMud + ' vezes (+' + c.diasAdd + ' dias) sem motivo registrado em comentário');
    else if (c.prorrogVencido) add('medio', 'PRORROG_VENCIDO', 'Prazo prorrogado depois de já ter vencido');
    if (c.pareceEmDiaMasPassou) add('medio', 'PASSOU_1O_PRAZO', 'Parece em dia, mas o primeiro prazo registrado (' + fmtD(c.firstDue) + ') já passou');
    if (c.bloq.length && c.g !== 'pre') add((c.venceLogo || c.venceHoje || c.vencido) ? 'alto' : 'medio', 'BLOQUEIO', 'Bloqueio: ' + c.bloq.join('; '));
    if (c.status2 === 'feito_coment') add('medio', 'COMENT_PRONTO', 'Comentário de ' + fmtD(c.coment.ev.t) + (c.coment.ev.by ? ' (' + c.coment.ev.by + ')' : '') + ' diz "' + c.coment.ev.txt.slice(0, 90) + '", mas o cartão continua em "' + c.lista + '"');
    if (c.due == null) add('medio', 'SEM_PRAZO', 'Sem prazo no cartão');
    if (!c.vend) add('baixo', 'SEM_RESP', 'Sem vendedor identificado no título');
    if (c.semAtualizDias != null && c.semAtualizDias > P.semAtualiz) add('baixo', 'SEM_ATUALIZ', 'Sem nenhuma atualização há ' + c.semAtualizDias + ' dias');
    s.sort((a, b) => SEV[b.sev] - SEV[a.sev]);
    c.alertas = s; c.sev = s.length ? s[0].sev : null; c.sevN = s.length ? SEV[s[0].sev] : 0;
    // ação sugerida + quem + até quando
    let acao = '', quem = '', ate = '';
    const top = s[0] ? s[0].cod : '';
    const lider = 'Líder ' + (c.setores[0] !== 'ND' ? SECTOR_N[c.setores[0]] : 'de produção');
    if (c.g === 'pre' && (top === 'VENCIDO' || top === 'VENCE_SEM_MATERIAL')) { acao = 'Confirmar com Compras/Estoque a data real de chegada; se não cobre o prazo, vendedor renegocia a entrega com o cliente'; quem = 'Compras + ' + (c.vend || 'vendedor'); }
    else if (c.bloq.length) { acao = 'Resolver o bloqueio (' + c.bloq[0].toLowerCase() + ') antes de programar'; quem = (c.vend || 'Vendedor') + ' + gerente'; }
    else if (c.lay.st !== 'ok' && (c.g === 'casa' || c.g === 'pre')) { acao = 'Cobrar arte/aprovação hoje (' + c.lay.txt.toLowerCase() + ')'; quem = c.vend || 'Vendedor'; }
    else if (c.g === 'casa') { acao = 'Programar no ' + (c.setores[0] !== 'ND' ? SECTOR_N[c.setores[0]] : 'setor') + ' e mover para "Em produção" ao iniciar'; quem = lider; }
    else if (c.g === 'prod') { acao = 'Verificar o que impede a conclusão e registrar no cartão'; quem = lider; }
    else if (top === 'SEM_PRAZO') { acao = 'Registrar o prazo no cartão'; quem = 'Pedidos/' + (c.vend || 'vendedor'); }
    else if (top === 'REMARC' || top === 'PRORROG_VENCIDO') { acao = 'Registrar o motivo da remarcação em comentário'; quem = 'Quem alterou o prazo'; }
    else if (c.g === 'pre') { acao = 'Acompanhar chegada do material'; quem = 'Compras'; }
    else { acao = 'Atualizar o cartão'; quem = c.vend || 'Responsável'; }
    const sevAte = { critico: today, alto: addBD(today, 1), medio: addBD(today, 2), baixo: addBD(today, 5) };
    ate = c.sev ? fmtD(dayStart(sevAte[c.sev])) : '';
    if (c.sev === 'critico') ate = 'hoje';
    c.acao = acao; c.quem = quem; c.ate = ate;
    c.urg = c.sevN * 1e6 + (c.vencido ? 5e5 + c.diasAtraso * 1000 : 0) + (c.due ? Math.max(0, 4e5 - (c.due - now) / 36e5) : 0);
  }
  // indicadores históricos por semana
  const wk0 = weekStart(wStart), wk1 = weekStart(now); const weeks = [];
  for (let w = wk0; w <= wk1; w += 7) weeks.push(w);
  // intervalos em grupo 'casa' (fila) para idade da fila por semana
  for (const c of all) {
    const iv = []; let enter = null;
    const g0 = c.moves.length ? (STAGES[c.moves[0].from] || STAGES.desconhecida).g : (c.open ? c.g : null);
    if (g0 === 'casa') enter = Math.max(wStart, c.created);
    for (const m of c.moves) {
      const gf = (STAGES[m.from] || {}).g, gt = (STAGES[m.to] || {}).g;
      if (gt === 'casa' && gf !== 'casa') enter = m.t;
      if (gf === 'casa' && gt !== 'casa' && enter != null) { iv.push([enter, m.t]); enter = null; }
    }
    if (enter != null && c.open && c.g === 'casa') iv.push([enter, null]);
    c.ivCasa = iv;
  }
  const model = { now, today, wStart, windowDays: raw.windowDays, params: P, cards: all, open, weeks, counts, fonte: raw.fonte || 'conexão Trello', boardsRead: Object.keys(raw.boards), errors: raw.errors || [], ignorados, conferencia: raw.conferencia || null };
  return model;
}

G.PainelModel = { ETAPAS_T, etapasOf, horasUteis, LOG_N, logistOf, producoesOf, hourBR, turnoOf, TURNO_N, COM_N, SAIDA_N, comentOf, ORIG_N, isBD, prevChegadaOf, linksOf, build, BOARDS, STAGES, GROUPS, OPEN_G, SECTORS, SECTOR_N, MAT_N, READ_STAGES, parseName, parseDesc, sectorsFrom, dayN, bdBetween, addBD, dayStart, weekStart, fmtD, fmtDY, fmtDT, median, pct, oid, DAY, motiveCat };
})(typeof window !== 'undefined' ? window : globalThis);
