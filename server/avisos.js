'use strict';
/*
 * Avisos por e-mail da Central (Ronaldo, 21/12):
 * - resumo diário dos prazos (atrasados, vencem hoje, críticos) para a lista de e-mails das Configurações
 * - aviso de cadastro novo esperando aprovação
 * A configuração fica no documento email/config: { para: [...], resumo: true, hora: 7, cadastro: true }.
 */
const { esc } = require('./email');

const PADRAO = { para: [], resumo: false, hora: 7, cadastro: true };
const SEV = { critico: 'Crítico', alto: 'Alto', medio: 'Médio' };

function createAvisos({ store, email, baseUrl, agora }) {
  const now = agora || (() => new Date());
  const cfg = () => Object.assign({}, PADRAO, (store.get('email/config').data) || {});
  const diaSP = d => d.toLocaleDateString('en-CA', { timeZone: 'America/Sao_Paulo' });
  const horaSP = d => parseInt(d.toLocaleString('en-US', { timeZone: 'America/Sao_Paulo', hour: 'numeric', hour12: false }), 10) % 24;
  const semanaSP = d => new Date(d.toLocaleString('en-US', { timeZone: 'America/Sao_Paulo' })).getDay();

  function montarResumo() {
    const r = store.get('resumo/atual').data;
    if (!r || !r.at) return null;
    const lista = (Array.isArray(r.acaoHoje) ? r.acaoHoje : []).slice(0, 15);
    const quando = new Date(r.at).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
    const velho = now() - new Date(r.at) > 24 * 3600e3;
    const n = (v, l, cor) => '<td align="center" style="padding:10px 6px;border:1px solid #eee;border-radius:8px"><div style="font-size:22px;font-weight:bold;color:' + cor + '">' + (v | 0) + '</div><div style="font-size:12px;color:#6b645b">' + l + '</div></td>';
    const criticos = lista.filter(c => c.sev === 'critico').length;
    let h = '<table role="presentation" width="100%" cellpadding="0" cellspacing="6"><tr>' + n(r.vencidos, 'atrasados', '#c0392b') + n(r.hoje, 'vencem hoje', '#d68910') + n(r.logo, 'vencem logo', '#d68910') + n(r.aberto, 'em aberto', '#1f1d1a') + '</tr></table>';
    if (velho) h += '<p style="color:#c0392b">Atenção: a última leitura do Trello é de ' + esc(quando) + '. Abra o painel para atualizar.</p>';
    else h += '<p style="color:#6b645b;font-size:12px">Leitura do Trello de ' + esc(quando) + '.</p>';
    if (lista.length) {
      h += '<p style="margin:16px 0 6px;font-weight:bold">O que pede ação hoje</p><table role="presentation" width="100%" cellpadding="6" cellspacing="0" style="font-size:13px;border-collapse:collapse">';
      for (const c of lista) {
        const ped = esc(c.ped || '') + (c.emp ? ' · ' + esc(c.emp) : '');
        const link = /^https:\/\/trello\.com\//.test(c.url || '') ? ' <a href="' + esc(c.url) + '" style="color:#b9770e">abrir</a>' : '';
        h += '<tr style="border-top:1px solid #eee"><td valign="top" style="white-space:nowrap;color:' + (c.sev === 'critico' ? '#c0392b' : '#d68910') + '">' + esc(SEV[c.sev] || c.sev || '') + '</td>' +
          '<td valign="top"><b>' + esc(c.cli || '') + '</b> ' + ped + link + '<br><span style="color:#6b645b">' + esc(c.etapa || '') + (c.prazo ? ' · prazo ' + esc(c.prazo) : '') + (c.vend ? ' · ' + esc(c.vend) : '') + '</span>' +
          (c.motivo ? '<br>' + esc(String(c.motivo).slice(0, 200)) : '') + (c.acao ? '<br><i>' + esc(String(c.acao).slice(0, 160)) + '</i>' : '') + '</td></tr>';
      }
      h += '</table>';
    } else h += '<p>Nenhum pedido pedindo ação urgente hoje.</p>';
    h += '<p style="margin-top:16px"><a href="' + esc(baseUrl()) + '/" style="background:#1f1d1a;color:#fff;padding:10px 16px;border-radius:8px;text-decoration:none">Abrir a Central</a></p>';
    const assunto = 'Produção hoje: ' + (r.vencidos | 0) + ' atrasados, ' + (r.hoje | 0) + ' vencem hoje' + (criticos ? ', ' + criticos + ' críticos' : '');
    const texto = assunto + '\n' + lista.map(c => '- ' + (SEV[c.sev] || '') + ': ' + (c.cli || '') + ' ' + (c.ped || '') + (c.prazo ? ' (prazo ' + c.prazo + ')' : '')).join('\n') + '\n\n' + baseUrl() + '/';
    return { assunto, html: email.modelo('Resumo da produção', h), texto };
  }

  async function enviarResumo(para) {
    const m = montarResumo();
    if (!m) return { ok: false, motivo: 'Ainda não há leitura do Trello salva. Abra o painel uma vez.' };
    return email.enviar({ para: para || cfg().para, assunto: m.assunto, html: m.html, texto: m.texto });
  }

  // chamado a cada 10 minutos: manda uma vez por dia, a partir da hora escolhida, de segunda a sábado
  async function tique() {
    const c = cfg(); const d = now();
    if (!c.resumo || !c.para.length || !email.ligado()) return null;
    if (semanaSP(d) === 0 || horaSP(d) < c.hora) return null;
    const hoje = diaSP(d); const ult = store.get('email/ultimo-resumo').data;
    if (ult && ult.dia === hoje) return null;
    store.set('email/ultimo-resumo', { dia: hoje, em: d.toISOString() }); // marca antes, para nunca mandar duas vezes
    const r = await enviarResumo(c.para);
    console.log('resumo diário por e-mail', r.ok ? 'enviado' : 'falhou: ' + r.motivo);
    return r;
  }

  async function avisarCadastro(u) {
    const c = cfg(); if (!c.cadastro || !c.para.length || !email.ligado()) return null;
    const h = '<p><b>' + esc(u.nome) + '</b> (' + esc(u.login) + ') pediu acesso à Central e está esperando a sua aprovação.</p>' +
      '<p><a href="' + esc(baseUrl()) + '/configuracoes#usuarios" style="background:#1f1d1a;color:#fff;padding:10px 16px;border-radius:8px;text-decoration:none">Aprovar ou recusar</a></p>';
    return email.enviar({ para: c.para, assunto: 'Cadastro novo esperando aprovação: ' + u.nome, html: email.modelo('Cadastro novo', h), texto: u.nome + ' (' + u.login + ') pediu acesso. Aprove em ' + baseUrl() + '/configuracoes#usuarios' });
  }

  return { cfg, montarResumo, enviarResumo, tique, avisarCadastro, PADRAO };
}

module.exports = { createAvisos };
