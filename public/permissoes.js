/* Catálogo das permissões: abas do painel e ações liberáveis por perfil de acesso (categoria).
   Usado pelo painel e pela tela de Configurações; o servidor confere as ações que gravam dados. */
(function (G) {
  'use strict';
  const TABS = [['visao', 'Painel', 'op'], ['meta', 'Meta do dia', 'op'], ['prontos', 'Prontos e concluídos', 'op'], ['setores', 'Setores e equipe', 'op'], ['funil', 'Funil de produção', 'op'], ['material', 'Material na casa', 'op'], ['turnos', 'Produção por turno', 'op'], ['etapas', 'Tempo entre etapas', 'op'], ['ranking', 'Ranking da equipe', 'op'], ['previsao', 'Previsão e carga', 'op'], ['cronograma', 'Cronograma', 'op'], ['gravacoes', 'Gravações por técnica', 'op'], ['carteira', 'Equipe e carteira', 'op'], ['pedidos', 'Pedidos', 'op'], ['alertas', 'Alertas', 'op'], ['plano', 'Plano de ação', 'op'], ['prazos', 'Prazos e remarcações', 'an'], ['produtividade', 'Produtividade', 'an'], ['conferencia', 'Conferência com o Trello', 'an'], ['qualidade', 'Qualidade dos dados', 'an'], ['como', 'Como ler o painel', 'an']];
  const ACOES = [
    ['relatorio', 'Gerar relatório', 'Botão Relatório: relatório do dia e do período, para baixar ou imprimir'],
    ['exportar', 'Exportar planilhas', 'Botões de exportar tabelas (CSV)'],
    ['meta', 'Ajustar a meta do dia', 'Muda a meta de pedidos prontos e de saídas de hoje'],
    ['alertas', 'Ajustar limites dos alertas', 'Muda quando um pedido vira alerta (vale para todos)'],
    ['equipe', 'Editar equipe da produção', 'Setores, responsáveis e ajudantes'],
    ['recados', 'Publicar recados', 'Recados da tela de entrada']
  ];
  const eu = () => G.USUARIO || null;
  const ehAdmin = u => !u || u.papel === 'admin';
  // sem usuário (artifact, testes) = tudo liberado
  const pode = (acao, u) => { u = u === undefined ? eu() : u; return ehAdmin(u) || !!(u.perm && (u.perm.acoes || []).includes(acao)); };
  const abaOk = (aba, u) => { u = u === undefined ? eu() : u; if (ehAdmin(u) || !u.perm || !Array.isArray(u.perm.abas)) return true; return u.perm.abas.includes(aba) || aba === 'como'; };
  G.Perm = { TABS, ACOES, pode, abaOk };
})(typeof window !== 'undefined' ? window : globalThis);
