# Central de Produção · Grupo RMB

Painel de produção dos quadros **FORTUNE GERAL** e **PRODUCAO EVOLUTE** do Trello, com visões Juntos / Fortune Geral / Produção Evolute, funil por etapa, material na casa, previsão de carga, cronograma, gravações por técnica, alertas, plano de ação, prazos e remarcações, produtividade e relatório.

Nasceu como um artifact no claude.ai e agora roda como plataforma própria, com login de usuários.

## Como funciona

```
navegador (public/)                         servidor (server/)                  Trello
index.html, app.js, model.js, plano.js  ->  /api/mcp  (traduz para REST)   ->  api.trello.com
plataforma.js (ponte)                   ->  /api/db   (última leitura)
login.html                              ->  /api/login, /sair
```

- `public/app.js`, `model.js`, `plano.js` e `index.html` são os arquivos do artifact, quase sem mudanças. O app chamava `window.claude.use('mcp' | 'db' | 'downloads')`; o `public/plataforma.js` recria essa interface falando com o servidor.
- `server/trello.js` atende as mesmas ações que o app usava no conector do Trello (`trelloReadCard`: `list_by_list`, `get`, `list_custom_field_items`, `list_activity`, `list_attachments`; `trelloReadBoard`: `list_activity`) usando a API REST, e devolve no mesmo formato. Só os quadros de `TRELLO_BOARDS` são acessíveis. Há fila (~9 leituras/s) e cache curto para vários usuários não estourarem o limite do Trello.
- `server/auth.js`: usuários em `DATA_DIR/usuarios.json` (senha com scrypt) e sessão em cookie assinado.
- `server/store.js`: a cópia compartilhada da última leitura fica em `DATA_DIR/docs/`.
- Sem dependências externas: só Node 20+.

## Rodar no computador

```bash
cp .env.example .env        # preencha TRELLO_KEY, TRELLO_TOKEN, SESSION_SECRET e ADMIN_SENHA
npm start                   # http://localhost:3000
npm test
```

### Chave do Trello

1. Entre em https://trello.com/power-ups/admin com uma conta que veja os dois quadros e crie uma integração (Power-Up) "Central de Produção".
2. Em **API key**, copie a chave (`TRELLO_KEY`) e clique em gerar **Token** (`TRELLO_TOKEN`).
3. Guarde só no `.env` ou nas variáveis do Railway. Nunca no GitHub.

### Usuários e permissões

Pelo navegador: menu lateral, **Configurações** (só administradores veem a parte de usuários). Lá dá para criar usuários, definir o papel (Administrador ou Usuário), marcar quais quadros cada um vê, bloquear o acesso e trocar senhas. Cada pessoa troca a própria senha em **Minha senha**.

- Quem vê só um quadro fica preso na visão dele; o servidor não devolve cartões nem histórico do outro quadro e não entrega a cópia compartilhada (que tem os dois).
- Bloquear um usuário ou trocar a senha derruba as sessões dele na hora.
- Sempre fica pelo menos um administrador ativo.

Pela linha de comando (cria como administrador):

```bash
npm run usuario -- adicionar sinara "Sinara"   # pede a senha
npm run usuario -- senha sinara
npm run usuario -- remover sinara
npm run usuario -- listar
```

No primeiro start, se não houver usuários e `ADMIN_LOGIN`/`ADMIN_SENHA` estiverem definidos, o servidor cria esse usuário.

## Trazer uma versão nova do artifact

O painel continua evoluindo no claude.ai. Para atualizar o código:

1. Baixe `index.html`, `app.js`, `model.js` e `plano.js` do artifact e copie para `public/`.
2. Rode `npm run adaptar`. O script reaplica os ajustes da plataforma (carregar `plataforma.js`, mensagens de erro, backup) e para com erro se algum trecho mudou.
3. Se o app passou a usar uma ação nova do Trello, adicione em `server/trello.js` e um teste em `test/trello.test.js`.

## Próximas fases (não feitas aqui)

1. **Railway**: criar o serviço a partir deste repositório, com um volume montado em `/data` (`DATA_DIR=/data`) e as variáveis do `.env.example`. Health check em `/saude`.
2. **Atualização ao vivo**: webhook do Trello para o servidor e leitura feita uma vez no servidor, em vez de cada navegador.
3. **Backup noturno no Google Drive** feito pelo servidor (na plataforma o navegador não faz mais o backup).
4. **Subdomínio** `trello.grupormbcrm.com.br` apontando para o Railway (precisa de um registro CNAME no DNS).
