# Plano de Ranking 3D, Segurança e Comunidade — SECTOR 26

> Decisões fechadas para a próxima etapa:
> - **Infraestrutura do ranking 3D:** **Cloudflare Worker + D1 (+ Turnstile)** — 100% no plano gratuito, sem exigir cartão de crédito/Blaze.
> - **Modo competitivo oficial do ranking 3D:** **Time Trial (1 volta limpa, solo, Pro, sem assistências e sem IA/rubber-banding)**. A corrida de 3 voltas contra IA continua como modo arcade principal (com Fácil/Pro).

---

## 1. O que já foi endurecido (Fase 1)

- **Validação compartilhada (`src/ranking/validation.js`):**
  - Sanitização estrita de nome (`[A-Z0-9]`, máx. 8 caracteres) e data (`YYYY-MM-DD`).
  - Limite físico mínimo de tempo para impedir `time: 1` no ranking local/Firebase (`30 000 ms` no 2D 3 voltas; `19 000 ms` no 3D Circuito Aurora 1 volta).
- **Correção de HTML injection / XSS (`src/v2/ui/start-menu.js` e `src/v2/ui/hud.js`):**
  - Tabela de ranking e tabela de resultados agora usam `document.createElement` + `textContent` em vez de `innerHTML`.
- **Separação de armazenamento 2D × 3D (`src/v2/main.js`):**
  - 2D mantém `apexz_rankings`; 3D usa `apex_v2_rankings`.
- **CSP e `referrer` (`index.html`, `play/index.html`, `prototype/index.html`):**
  - Política de conteúdo mínima compatível com Google Fonts, Spotify (landing), Firebase (2D) e AudioWorklet `blob:` (3D).
- **CI (`.github/workflows/ci.yml`):**
  - Agora executa `npm test` além de `npm run build`.
- **Regras Firestore (`firestore.rules` + `firebase.json`):**
  - Bloqueio padrão (`allow read, write: if false`) fora de `rankings/leaderboard`.
  - No documento legado 2D: proíbe `delete`, campos extras, arrays com mais de 50 itens e encolhimento do ranking.
  - Para aplicar no projeto Firebase: revise no Console ou publique com `firebase deploy --only firestore:rules`.

---

## 2. Arquitetura do Ranking 3D Gratuito (Fase 2)

Por que **Cloudflare Worker + D1** vence o Firebase gratuito (Spark) para este jogo:
- O Firebase Spark **não inclui Cloud Functions**, então não dá para validar tempos no servidor sem upgrade para o plano Blaze.
- `src/v2/simulation/` e `src/v2/tracks/` já são **JS puro, headless e determinístico**, então rodam diretamente no Cloudflare Worker em ~5–15 ms.

### Fluxo de Anti-Cheat (Server-Side Replay Verification)

Sempre que uma mudança em `src/v2/simulation/` ou `src/v2/tracks/` alterar o resultado da simulação, incremente `RULES_VERSION` e publique o Worker antes do frontend. Assim, versões incompatíveis são rejeitadas explicitamente em vez de falharem como uma volta incompleta.

1. **`POST /api/runs/start`**
   - Recebe `{ trackId, mode: "time_trial", rulesVersion }`.
   - Valida Turnstile (opcional/recomendado contra bots).
   - Emite `runToken` assinado (HMAC) com `runId`, `trackId`, `seed`, `rulesVersion`, `issuedAt` e expiração curta (ex.: 5 min).
2. **Durante a volta (cliente):**
   - Grava inputs quantizados por tick (60 Hz) em formato compacto: `steering` (`int8`) + bitmask (`throttle`, `brake`, `boost`, `aeroMode`).
   - Run-length / delta encoding deixa 1 volta (~35–50 s) com poucos KB.
3. **`POST /api/runs/submit`**
   - Recebe `{ runToken, name, teamId, inputs, claimedLapMs }`.
   - O Worker verifica assinatura/expiração do `runToken` e confere `Date.now() - issuedAt >= claimedLapMs - margem`.
   - O Worker **re-simula a volta usando os mesmos módulos `src/v2/simulation/` + `src/v2/tracks/`**.
   - Se `lapCompleted === true` e `checkpointMask === 7`, grava **o tempo calculado pelo servidor** (ignorando `claimedLapMs`) e salva o replay compacto para uso como **Ghost**.
   - Aplica rate limit por IP/sessão e filtro de nomes.
4. **`GET /api/leaderboard?trackId=aurora-prototype&scope=weekly|all`**
   - Retorna Top 50 paginado com `id`, `name`, `teamId`, `lapMs`, `sectorSplits`, `weekKey`, `createdAt`, `hasGhost`.
5. **`GET /api/runs/:id/ghost`**
   - Retorna os inputs/amostras verificados da volta para o jogador correr contra o Ghost do #1 ou de um amigo (`?challenge=<runId>`).

### Esquema SQL sugerido (Cloudflare D1)

```sql
CREATE TABLE runs (
  id TEXT PRIMARY KEY,
  track_id TEXT NOT NULL,
  mode TEXT NOT NULL DEFAULT 'time_trial',
  rules_version TEXT NOT NULL,
  week_key TEXT NOT NULL,          -- ex.: '2026-W51'
  player_name TEXT NOT NULL,
  team_id TEXT NOT NULL,
  lap_ms INTEGER NOT NULL,
  s1_ms INTEGER,
  s2_ms INTEGER,
  s3_ms INTEGER,
  replay_blob BLOB NOT NULL,
  created_at INTEGER NOT NULL
);

CREATE INDEX idx_runs_board ON runs (track_id, mode, rules_version, lap_ms ASC);
CREATE INDEX idx_runs_weekly ON runs (track_id, mode, rules_version, week_key, lap_ms ASC);
```

---

## 3. Estratégia de Comunidade (Fase 3 e 4)

Em vez de multiplayer em tempo real (que sofre com salas vazias no início), foque em **multiplayer assíncrono + desafio semanal**:

1. **Ghost Racing + link `?challenge=<runId>`:**
   - Ao concluir uma volta verificada, botão **"Desafiar amigo"** copia o link que já abre o Circuito Aurora com o fantasma daquela volta.
2. **Card PNG compartilhável (visual RRT4):**
   - Gerado localmente em Canvas (tempo, posição, setores roxos, equipe e endereço do jogo) para postar em WhatsApp, Discord, Stories e TikTok.
3. **Etapa da Semana (Weekly Hotlap):**
   - Ranking semanal resetando toda segunda-feira (`week_key`), mantendo o histórico all-time separado para que novos jogadores sempre consigam disputar o P1.
4. **Discord enxuto (4 canais) + webhook:**
   - `#recordes` (webhook do Worker quando entrar no Top 3 ou bater o recorde da semana), `#feedback-e-bugs`, `#novas-pistas`, `#clipes`.
5. **Canais iniciais de aquisição:**
   - Publicar no **itch.io** (descoberta orgânica de jogos de navegador).
   - Clipes curtos de 15–30 s com o gancho *F1 2026 no navegador (Modo X/Z + Overtake)*.
   - Divulgação em `r/webgames`, `r/threejs`, `r/f1game`, `r/simracing` e TabNews.
   - Futuro: aceitar pistas da comunidade via JSON (`controlPoints`) seguindo `src/v2/tracks/aurora-prototype.js`.
