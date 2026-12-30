# Plano Multiagente — 2 Novos Modos (`CORTE AO VIVO` & `Volta 8`)

> **Status:** Planejamento congelado e pronto para execução paralela por agentes independentes.
> **Não implementado ainda:** este pacote define arquitetura, contratos, propriedade exclusiva de arquivos, gates científicos de validação e ordem de merge.

## 1. Decisões fechadas (não reabrir sem pedido do usuário)

1. **Modo 1 — Carro-chefe (`live_cut` / `CORTE AO VIVO`):**
   - Eliminação por **relógio fixo de `16s`** após **`12s` de aquecimento** (independe do comprimento da pista, que varia de `1553m` a `2312m`).
   - **Audiência fatal** (`0–100%`, estilo _Mullet MadJack_) **desde a v1**, com trava anti-injustiça em trechos secos (`>110m` de rivais e fora de curva), validada pelos Gates `G1–G6`.
   - **Batata quente:** último carro nos `5s` finais fica marcado **NA MIRA**; ultrapassar transfere a mira imediatamente.
   - **Final 1v1 (`SP Battle`):** ao sobrarem 2 carros, borracha (`updateRubberBanding`) é **100% desligada**, e 2 barras de moral/HP (`VOCÊ` vs `RIVAL`) definem o vencedor (`K.O.`).
2. **Modo 2 — Viral / Experimental (`volta8` / `Volta 8`):**
   - MVP em **1 pista (`aurora-prototype`)**, loop `VOLTA 0 → VOLTA 8`.
   - **Sem `pit lane` novo:** usa a largura real da reta de largada (`13.5–15.0m`, `22.5–26m` com escape) com **portão binário de 2 faixas** (`ESQ: NORMAL` / `DIR: ANOMALIA`).
   - **Anomalias revisadas** (antigas `#6 câmera inclinada` e `#12 portão invertido` **removidas** por enjoo/confusão; substituídas por `eclipse_sky` e `checker_grid`). `silence_heartbeat` (`#9`) é **obrigatório** ter sinalização visual explícita para quem joga sem som.
   - **Zero rebuild de malhas estáticas** (`mergeStaticMeshesByMaterial`): todas as 12 anomalias são dinâmicas (carros, clima/shader, áudio, HUD ou overlays leves).
3. **Preservação do jogo existente (obrigatório):**
   - `Correr` (`race`, 3 voltas clássicas) vai para **segundo plano** como botão discreto `Clássico` em `.menu-secondary` (acesso em 1 toque, nada é deletado).
   - `Contra o relógio`, `Ranking`, `Desafio diário`, `Treinar`, `Escola de pilotagem`, `Equipe`, `Ajustes` e a física determinística `2026.3` (`legacySurfacePhysics`) permanecem **intactos**.
   - **Proibido** redesenhar o layout/paleta amarela RRT4 do menu principal ou alterar céu/nuvens base do jogo normal.
   - **Proibido** misturar a chuva fixa de TV (`broadcastRainLayer`) com a chuva cilíndrica de corrida (`rainCylinder`).

## 2. Grafo de Execução Paralela (3 Ondas · Zero Colisão de Arquivos)

```mermaid
flowchart TD
    subgraph W1["Onda 1 — 100% Paralela (5 agentes, arquivos disjuntos)"]
        A1["A1 · live-cut-sim\n(regras + simulação + testes)"]
        A3["A3 · volta8-sim\n(catálogo 12 + simulação + testes)"]
        B1["B1 · audio-tension\n(mode-sfx.js + testes)"]
        B2["B2 · hud-ui\n(live-cut-hud + volta8-hud + modes.css)"]
        B3["B3 · render-effects\n(live-cut-visuals + volta8-visuals)"]
    end

    subgraph W2["Onda 2 — Validação Científica"]
        A2["A2 · monte-carlo-qa\n(3 personas · Gates G1–G6 + H1/H3/H4)"]
    end

    subgraph W3["Onda 3 — Integração & Verificação Mobile"]
        C1["C1 · integration-verify\n(main/session/race/html/renderer/tests/390x844)"]
    end

    A1 --> A2
    A3 --> A2
    A1 --> C1
    A3 --> C1
    B1 --> C1
    B2 --> C1
    B3 --> C1
    A2 --> C1
```

## 3. Tabela de Propriedade Exclusiva de Arquivos

> **Regra de ouro:** nenhum agente pode editar arquivo fora da sua linha. Qualquer necessidade de ajuste em arquivo compartilhado deve ser registrada como nota de handoff para `C1`.

| Agente   | Onda | Depende de | Arquivos que **CRIA / EDITA** (exclusivos)                                                                                                                                                                                                                                                    | Pacote                                                       |
| -------- | ---- | ---------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------ |
| **`A1`** | 1    | —          | `src/v2/config/live-cut-rules.js`, `src/v2/simulation/live-cut.js`, `test/v2-live-cut.test.mjs`                                                                                                                                                                                               | [A1-live-cut-sim.md](./tasks/A1-live-cut-sim.md)             |
| **`A3`** | 1    | —          | `src/v2/config/volta8-anomalies.js`, `src/v2/simulation/volta8.js`, `test/v2-volta8.test.mjs`                                                                                                                                                                                                 | [A3-volta8-sim.md](./tasks/A3-volta8-sim.md)                 |
| **`B1`** | 1    | —          | `src/v2/audio/mode-sfx.js`, `test/v2-mode-sfx.test.mjs`                                                                                                                                                                                                                                       | [B1-audio-tension.md](./tasks/B1-audio-tension.md)           |
| **`B2`** | 1    | —          | `src/v2/ui/live-cut-hud.js`, `src/v2/ui/volta8-hud.js`, `race/modes.css`, `test/v2-mode-hud.test.mjs`                                                                                                                                                                                         | [B2-hud-ui.md](./tasks/B2-hud-ui.md)                         |
| **`B3`** | 1    | —          | `src/v2/rendering/live-cut-visuals.js`, `src/v2/rendering/volta8-visuals.js`, `test/v2-mode-visuals-contract.test.mjs`                                                                                                                                                                        | [B3-render-effects.md](./tasks/B3-render-effects.md)         |
| **`A2`** | 2    | `A1`, `A3` | `scripts/validate-new-modes.mjs`, `test/v2-mode-gates.test.mjs` _(tuning de `live-cut-rules.js` apenas se G1–G6 falhar)_                                                                                                                                                                      | [A2-monte-carlo-qa.md](./tasks/A2-monte-carlo-qa.md)         |
| **`C1`** | 3    | Waves 1–2  | `race/index.html`, `src/v2/main.js`, `src/v2/game/session.js`, `src/v2/simulation/race.js`, `src/v2/ai/rival-pace.js`, `src/v2/rendering/renderer-3d.js`, `src/v2/rendering/environment-3d.js`, `src/v2/audio/engine-audio.js`, `src/v2/ui/hud.js`, `src/v2/ui/start-menu.js`, `package.json` | [C1-integration-verify.md](./tasks/C1-integration-verify.md) |

## 3.1. Status de Alocação (Live Claim — evitar colisão entre nuvens)

| Agente   | Onda | Status                | Responsável            | Atualizado em |
| -------- | ---- | --------------------- | ---------------------- | ------------- |
| **`A1`** | 1    | **`CONCLUÍDO`**       | Antigravity (sessão 1) | 2026-12-30    |
| **`B1`** | 1    | **`CONCLUÍDO`**       | Antigravity (sessão 1) | 2026-12-30    |
| **`B3`** | 1    | **`CONCLUÍDO`**       | Antigravity (sessão 1) | 2026-12-30    |
| **`A3`** | 1    | `EM ANDAMENTO`        | Codex (sessão 2)       | 2026-12-30    |
| **`B2`** | 1    | `EM ANDAMENTO`        | Codex (sessão 2)       | 2026-12-30    |
| **`A2`** | 2    | `AGUARDANDO A3`       | —                      | 2026-12-30    |
| **`C1`** | 3    | `AGUARDANDO A3/B2/A2` | —                      | 2026-12-30    |

> **Handoff `A1` → `A2`/`C1`:** `stepLiveCut` lê `race.track.length`, `race.track.samples[player.trackIndex].curvature`, `race.cars[]` (`id`, `name`, `isPlayer`, `lap`, `s`, `finished`, `finishOrder`, `positionRank`, `eliminated`) e `race.player` (`nearMissIds`, `driftCharge`, `apexXFlashTimer`, `overdriveTimer`, `isBraking`, `surfaceType`), além de aceitar `race.events` (`duel_won`, `wall_hit`) e eventos explícitos opcionais (`near_miss`, `apex_x`, `drift_mini_turbo`). Checar `state.disableRubberBanding` antes de chamar `updateRubberBanding`.
>
> **Handoff `B1`/`B3` → `C1`:** `createModeSfx` roteia tudo por `getBus()` e é seguro com contexto `null`/mudo. `live-cut-fx` usa `<= 2` draw calls e `volta8-fx` usa `1–2` ativos (`<= 3` máx.) com reset estrito em `getEnvOverrides({ anomalyId: null })`.

## 4. Documentos de Referência

- [CONTRACTS.md](./CONTRACTS.md) — **Contratos congelados** (tipos, assinaturas, constantes, eventos, IDs DOM, classes CSS, overrides de shader/áudio).
- [VALIDATION.md](./VALIDATION.md) — **Base científica e gates** (MDA, PENS, Flow, CLT, HEP/PLAY, Pinelle 2008 + métricas `G1–G6` e `H1–H5`).

## 5. Como cada agente deve encerrar sua tarefa

1. Rodar `npm test` (mais os testes novos da sua própria entrega).
2. Rodar `npx prettier --check <seus-arquivos>` (config em `.prettierrc.json`).
3. Não tocar em arquivos de outros agentes.
4. Deixar commit limpo no formato Conventional Commits (ex: `feat(live-cut): ...` ou `test(qa): ...` — o repo usa `semantic-release`).
5. Em push direto para `main`, sempre executar `git pull --rebase origin main && git push origin main`. Preferencialmente, cada agente paralelo da Onda 1 trabalha em **branch própria** (`feat/two-modes-a1`, `feat/two-modes-a3`, `feat/two-modes-b1`, `feat/two-modes-b2`, `feat/two-modes-b3`) e `C1` faz o merge ordenado.
