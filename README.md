# Forma | Sistema Integrado de Gestão

Base inicial para a Prova de Aptidão Profissional, com frontend React/Vite, API Express e PostgreSQL.

O registo diário está integrado nesta aplicação: os valores globais, stocks e despesas por categoria são guardados na API PostgreSQL existente. Não é necessário configurar um projeto Supabase.

## Estrutura

```text
pap/
├── index.html                  # Entrada do frontend Vite/React
├── package.json                # Frontend, build e publicação gh-pages
├── vite.config.js
├── src/
│   ├── main.jsx
│   ├── pages/Dashboard.jsx
│   ├── pages/DailyRegister.jsx
│   ├── lib/api.js
│   └── styles.css
├── backend/
│   ├── .env.example
│   ├── package.json
│   └── src/
│       ├── db.js
│       ├── server.js
│       ├── middleware/async-handler.js
│       └── routes/
│           ├── auth.js
│           └── daily-records.js
└── database/
    ├── schema.sql
    └── migrations/20261203162000_daily_records.sql
```

## Frontend e GitHub Pages

Na raiz, execute `npm install` e `npm run dev`; o Vite serve a aplicação em `http://localhost:5173`. A API arranca em `http://localhost:4000`. Para publicar, defina `VITE_API_URL` com o endereço público da API no ambiente de compilação. Em **Settings → Pages → Build and deployment**, selecione **GitHub Actions** como origem. O workflow `.github/workflows/deploy.yml` compila e publica `dist/` automaticamente quando há alterações na branch padrão; `base` em `vite.config.js` deve corresponder ao nome do repositório (atualmente `/pap/`). O frontend é estático; segredos e operações de autenticação permanecem na API.

## API e PostgreSQL

1. Crie uma base PostgreSQL e execute `database/schema.sql`.
2. Execute `database/migrations/20261203162000_daily_records.sql` para criar as tabelas do registo diário e as categorias predefinidas.
3. Copie `backend/.env.example` para `backend/.env`, defina `DATABASE_URL`, um `JWT_SECRET` aleatório com pelo menos 32 bytes e os domínios em `CLIENT_ORIGINS`.
4. Em `backend/`, execute `npm install` e `npm run dev`.

Rotas iniciais: `GET /api/health`, `POST /api/auth/login` e `POST /api/auth/users`. Administradores podem criar gestores e funcionários; gestores podem criar funcionários. Não existe registo público. Crie o primeiro administrador por um processo controlado diretamente na base de dados antes de disponibilizar a aplicação. Configure o domínio exato do GitHub Pages em `CLIENT_ORIGINS`. Em alojamento gerido, ative TLS para PostgreSQL conforme as opções do fornecedor.

As rotas autenticadas `/api/daily-records` permitem consultar e guardar os valores diários. Administradores e gestores consultam todos os registos; funcionários só consultam e alteram os que criaram. Cada data aceita um registo, e guardar Global, Stocks ou Despesas atualiza apenas essa secção. A gestão de categorias e a eliminação do histórico são restritas a administradores e gestores.

O token JWT deve ser enviado pela aplicação em `Authorization: Bearer <token>`. Antes de produção, acrescente limitação de tentativas de login, recuperação de conta, política de retenção/apagamento RGPD e um processo seguro de criação do primeiro administrador. Não guarde dados pessoais nos logs.