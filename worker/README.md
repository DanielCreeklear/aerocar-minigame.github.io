# SECTOR 26 — Worker de Ranking 3D (Gratuito)

Backend **Cloudflare Worker + D1** que re-simula cada volta de Time Trial com os mesmos módulos `src/v2/simulation/` e `src/v2/tracks/` do jogo. Zero custo no plano gratuito da Cloudflare.

## Passo a passo para publicar (~5 minutos)

```bash
cd worker

# 1. Login gratuito na Cloudflare
npx wrangler login

# 2. Criar o banco SQL gratuito (D1)
npx wrangler d1 create sector26-ranking
# -> Copie o "database_id" gerado e cole em worker/wrangler.toml

# 3. Criar as tabelas
npx wrangler d1 execute sector26-ranking --remote --file=./schema.sql

# 4. Definir a chave secreta HMAC (use qualquer string aleatória >= 32 chars)
npx wrangler secret put SIGNING_SECRET

# 5. (Opcional) Bot no Discord para anunciar Top 3 da semana em #recordes
npx wrangler secret put DISCORD_WEBHOOK_URL

# 6. (Opcional) Cloudflare Turnstile contra bots
npx wrangler secret put TURNSTILE_SECRET

# 7. Publicar!
npx wrangler deploy
```

No final do `wrangler deploy`, copie a URL `https://sector26-ranking.<seu-subdominio>.workers.dev` e configure no repositório GitHub:

- **GitHub Secrets / Variables:** `VITE_RANKING_API_URL` = URL do Worker (sem barra no final).
- Em `.github/workflows/deploy.yml`, passe `VITE_RANKING_API_URL: ${{ vars.VITE_RANKING_API_URL }}` no step `npm run build`.

## Teste local

```bash
cd worker
npm run db:init:local
npx wrangler secret put SIGNING_SECRET   # ou crie worker/.dev.vars com SIGNING_SECRET=...
npm run dev
```

Em outro terminal, na raiz do projeto:

```bash
VITE_RANKING_API_URL=http://127.0.0.1:8787 npm run dev
```


## Desafio diário

O Worker escolhe uma pista a cada dia UTC, em rotação entre as cinco pistas. Os resultados diários ficam separados dos placares semanal e geral na tabela `runs`, sem migração de banco. O jogo recebe a data e a pista pelo placar de hoje. Os convites continuam abrindo os fantasmas de resultados anteriores.

Publique o Worker atualizado antes de liberar o placar diário no site. O valor `RANKING_RULES_VERSION` mantém a versão usada pelos placares públicos atuais. Após o deploy, consulte `/api/leaderboard?scope=daily` para conferir a data e a pista e verifique se os placares semanal e geral ainda listam suas voltas anteriores.
