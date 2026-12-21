'use strict';
/*
 * Envio de e-mail pelo Resend (https://resend.com), o mesmo do CRM.
 * Variáveis: RESEND_API_KEY e EMAIL_REMETENTE (ex.: "Central de Produção <producao@grupormbcrm.com.br>").
 * Sem a chave, nada é enviado: enviar() devolve { ok: false, motivo: 'desligado' } e o resto da Central segue normal.
 */
const EMAIL_RE = /^[^@\s<>,;]+@[^@\s<>,;]+\.[^@\s<>,;]+$/;
const esc = v => String(v == null ? '' : v).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

function createEmail(opts) {
  const key = opts.key || '';
  const from = opts.from || 'Central de Produção <producao@grupormbcrm.com.br>';
  const doFetch = opts.fetch || fetch;
  const ligado = () => !!key;
  async function enviar({ para, assunto, html, texto }) {
    const to = [].concat(para || []).map(x => String(x).trim().toLowerCase()).filter(x => EMAIL_RE.test(x));
    if (!key) return { ok: false, motivo: 'desligado' };
    if (!to.length) return { ok: false, motivo: 'sem destinatário' };
    const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), 15000);
    try {
      const r = await doFetch('https://api.resend.com/emails', {
        method: 'POST', signal: ctl.signal,
        headers: { Authorization: 'Bearer ' + key, 'Content-Type': 'application/json' },
        body: JSON.stringify({ from, to, subject: String(assunto || '').slice(0, 200), html, text: texto })
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) { console.error('e-mail recusado pelo Resend', r.status, j && j.message); return { ok: false, motivo: (j && j.message) || 'Resend ' + r.status }; }
      return { ok: true, id: j.id };
    } catch (e) { console.error('e-mail:', e.message); return { ok: false, motivo: e.name === 'AbortError' ? 'tempo esgotado' : e.message }; }
    finally { clearTimeout(t); }
  }
  // moldura simples, no tom da Central (funciona em Gmail e Outlook)
  function modelo(titulo, corpoHtml, rodape) {
    return '<!doctype html><html><body style="margin:0;background:#f4f1ec;font-family:Arial,Helvetica,sans-serif;color:#1f1d1a">' +
      '<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:24px 12px">' +
      '<table role="presentation" width="600" cellpadding="0" cellspacing="0" style="max-width:600px;width:100%;background:#fff;border-radius:12px;border:1px solid #e6e0d6">' +
      '<tr><td style="padding:20px 24px 8px;font-size:12px;color:#8a8278;letter-spacing:.04em;text-transform:uppercase">Central de Produção</td></tr>' +
      '<tr><td style="padding:0 24px 8px;font-size:20px;font-weight:bold">' + esc(titulo) + '</td></tr>' +
      '<tr><td style="padding:8px 24px 20px;font-size:14px;line-height:1.5">' + corpoHtml + '</td></tr>' +
      '<tr><td style="padding:12px 24px;border-top:1px solid #eee;font-size:11px;color:#8a8278">' + esc(rodape || 'E-mail automático da Central de Produção. Não responda.') + '</td></tr>' +
      '</table></td></tr></table></body></html>';
  }
  return { ligado, enviar, modelo, remetente: from };
}

module.exports = { createEmail, EMAIL_RE, esc };
