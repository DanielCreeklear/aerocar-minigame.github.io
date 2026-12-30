# Tarefa `B2` — HUD Mobile Reduzido & Overlays (`≤ 4 chunks`)

- **Onda:** 1 (100% paralela)
- **Branch sugerida:** `feat/two-modes-b2`
- **Dependências:** nenhuma (segue `CONTRACTS.md`)
- **Referências obrigatórias:** [CONTRACTS.md](../CONTRACTS.md#5-contrato-b2--hud--overlays-mobile-racemodescss), [VALIDATION.md](../VALIDATION.md#1-pilares-científicos-utilizados)

## Propriedade exclusiva de arquivos

**Criar/editar APENAS:**

- `src/v2/ui/live-cut-hud.js`
- `src/v2/ui/volta8-hud.js`
- `race/modes.css`
- `test/v2-mode-hud.test.mjs`

**Proibido tocar:** `race/index.html`, `race/style.css`, `src/v2/ui/hud.js`, `src/v2/ui/start-menu.js`, `main.js`. _(Não alterar o visual amarelo RRT4 do menu principal! `C1` importa `race/modes.css` e chama os módulos.)_

## Escopo

1. **`src/v2/ui/live-cut-hud.js`:**
   - Criar container isolado `#lc-hud-root` usando apenas prefixos `#lc-` / `.lc-*`.
   - `#lc-master-bar`: barra única no topo central combinando **Audiência (0–100%)** + aviso pulsante vermelho/dígito `5..1` nos últimos `5s` do corte (evita 2 barras separadas — Carga Cognitiva!).
   - `#lc-pos-pill`: posição compacta (`4/6`), discreta.
   - `#lc-sp-panel`: barras `VOCÊ` vs `RIVAL` exibidas **exclusivamente** em `phase === "final"`.
   - `#lc-end-overlay`: `"SINAL CAIU"` / `"CORTADO"` / `"K.O."` + razão curta (`<= 4 palavras`) + botão `#lc-retry-btn` (`DENOVO`, **altura mínima `>= 44px`**).
   - Respeitar `prefers-reduced-motion` nas pulsações.
2. **`src/v2/ui/volta8-hud.js`:**
   - Container `#v8-hud-root` com prefixos `#v8-` / `.v8-*`.
   - `#v8-lap-badge`: `VOLTA 0/8` .. `VOLTA 8/8` (ou `lapLabelOverride`).
   - `#v8-gate-hint`: `← NORMAL | ANOMALIA →` visível apenas nos últimos `260m` antes da largada.
   - `#v8-mute-cue` + `#v8-heartbeat-vignette`: obrigatórios quando `muteEngineWithHeartbeat === true` (acessibilidade para quem joga no mudo — Gate `H3`).
   - `#v8-reset-overlay`: estática leve de `0.45s` + `messagePt` (≤ 5 palavras).
   - `#v8-win-overlay`: `"ESCAPE · VOLTA 8"` + `#v8-retry-btn` (**`>= 44px`**).
3. **`race/modes.css`:**
   - Paleta coerente com o **SECTOR 26** (`#ffb808` âmbar RRT4, `#f3eedc` marfim, `#101318` carvão, `#e63946` vermelho broadcast).
   - **Proibido** brilho neon genérico, glassmorphism excessivo ou textos longos.
   - Contraste WCAG alto (nunca texto claro sobre `#ffb808`).
   - Layout seguro para `390×844` (com `safe-area-inset-top/bottom`).
4. **`test/v2-mode-hud.test.mjs`:**
   - Testar `createLiveCutHud` e `createVolta8Hud` com mock leve de DOM (verificar IDs, estados de visibilidade, `muteEngineWithHeartbeat` ligando `#v8-mute-cue`, `onRetry` acionável, `dispose()` removendo DOM).

## Verificação

```bash
node --test test/v2-mode-hud.test.mjs
npx prettier --check src/v2/ui/live-cut-hud.js src/v2/ui/volta8-hud.js race/modes.css test/v2-mode-hud.test.mjs
```

## Critério de pronto (DoD)

- Alvos de toque `>= 44px`, contraste forte, ≤ 4 chunks no `CORTE AO VIVO`, testes verdes, Prettier limpo.
