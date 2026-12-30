# Tarefa `C1` — Integração, Menu, QA Mobile `390×844` & Push

- **Onda:** 3 (depende de `A1`, `A2`, `A3`, `B1`, `B2`, `B3`)
- **Branch:** `main` (ou PR final para `main` após merge das Ondas 1–2)
- **Referências obrigatórias:** [README.md](../README.md), [CONTRACTS.md](../CONTRACTS.md), [VALIDATION.md](../VALIDATION.md)

## Propriedade exclusiva de arquivos

- `race/index.html`
- `src/v2/main.js`
- `src/v2/game/session.js`
- `src/v2/simulation/race.js`
- `src/v2/ai/rival-pace.js`
- `src/v2/rendering/renderer-3d.js`
- `src/v2/rendering/environment-3d.js`
- `src/v2/audio/engine-audio.js`
- `src/v2/ui/hud.js`
- `src/v2/ui/start-menu.js`
- `package.json` (adicionar novos testes ao script `"test"`)

## Escopo de integração

1. **Menu principal (preservando layout/paleta amarela RRT4!):**
   - Botão primário: **`CORTE AO VIVO`** (`data-mode="live_cut"`).
   - Botão secundário de destaque: **`Volta 8`** (`data-mode="volta8"`).
   - Em `.menu-secondary`: manter `Clássico` (modo `"race"` em segundo plano, 1 toque), `Contra o relógio` (preservado), `Equipe`, `Ranking`, `Ajustes`, `Treinar`, `Desafio diário`.
   - **Não** alterar céu/nuvens base nem reestilizar o menu amarelo.
2. **Simulação & IA (`race.js`, `rival-pace.js`, `session.js`, `main.js`):**
   - Adicionar `mode === "live_cut"` e `mode === "volta8"` sem tocar em `legacySurfacePhysics` (`2026.3`).
   - Em `rival-pace.js`: respeitar flag `race.disableRubberBanding === true` (ligada na final `SP Battle`).
   - Em `live_cut`: ocultar/repassar carros com `car.eliminated === true`, ligar `createLiveCutHud` (escondendo `hud-time`, `hud-best`, `hud-lap`, `hud-sector-split`, `hud-duel` textual redundante e `hud-gap-rival` longo).
   - Em `volta8`: forçar pista `aurora-prototype`, usar `createVolta8Hud` e aplicar `carBehavior` (`wrong_way`, `frozen_grid`, `giant_rival`, `mirror_clone`).
   - Conectar `createModeSfx` em `engine-audio.js` / `main.js` (e mutar motor quando `directives.muteEngineWithHeartbeat === true`, tocando `playHeartbeatPulse`).
3. **Renderização (`renderer-3d.js`, `environment-3d.js`):**
   - Conectar `createLiveCutVisuals` e `createVolta8Visuals` **sem** mexer nos merges estáticos nem misturar `rainCylinder` com `broadcastRainLayer`.
   - Aplicar overrides `{ rainTint, rainDirection, rainForceActive, skyMode }` em `environment-3d.js` garantindo retorno 100% neutro quando `anomalyId === null` (Gate `H1`).
4. **Suíte de testes (`package.json`):**
   - Incluir `test/v2-live-cut.test.mjs`, `test/v2-volta8.test.mjs`, `test/v2-mode-sfx.test.mjs`, `test/v2-mode-hud.test.mjs`, `test/v2-mode-visuals-contract.test.mjs`, `test/v2-mode-gates.test.mjs` no script `npm test`.
5. **Verificação completa (terminal + browser `390×844`):**
   - `npm test` (100% verde)
   - `npm run build`
   - `npm run format:check`
   - `node scripts/validate-new-modes.mjs` (conferir Gates `G1–G6`, `H1`, `H3`, `H4`)
   - Preview local em `390×844` (encerrar servidor ao final!):
     - Menu principal (confirmar layout RRT4 preservado + `CORTE AO VIVO` + `Volta 8` + `Clássico`).
     - `CORTE AO VIVO`: início (`warmup`), aviso `5s`, `final` `SP Battle`, `SINAL CAIU` / `DENOVO` (`>= 44px`).
     - `Volta 8`: validar **H1** (2 voltas normais idênticas), **H2** (todas as 12 anomalias visíveis na câmera `chase` padrão em `390×844`) e **H5** (`<= +3` draw calls, `0` erros WebGL/GLSL/JS).
     - Testar rapidamente `Clássico` e `Contra o relógio` para provar zero regressão.
6. **Publicação:**
   - Commit limpo (`feat: add CORTE AO VIVO and Volta 8 modes`), `git pull --rebase origin main && git push origin main`.

## Critério de pronto (DoD)

- Todos os testes + build + Prettier + Gates `G1–G6` + `H1–H5` aprovados.
- Nenhuma regressão visual/funcional nos modos antigos.
- Servidor de preview encerrado após QA.
