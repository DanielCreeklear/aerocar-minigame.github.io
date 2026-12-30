# Tarefa `A1` — Simulação Pura `CORTE AO VIVO`

- **Onda:** 1 (100% paralela)
- **Branch sugerida:** `feat/two-modes-a1`
- **Dependências:** nenhuma
- **Referências obrigatórias:** [CONTRACTS.md](../CONTRACTS.md#2-contrato-a1--corte-ao-vivo), [VALIDATION.md](../VALIDATION.md)

## Propriedade exclusiva de arquivos

**Criar/editar APENAS:**

- `src/v2/config/live-cut-rules.js`
- `src/v2/simulation/live-cut.js`
- `test/v2-live-cut.test.mjs`

**Proibido tocar:** `race.js`, `vehicle.js`, `powertrain.js`, `main.js`, `hud.js`, `race/index.html`, qualquer arquivo 3D ou de outros agentes.

## Escopo

1. Implementar `LIVE_CUT_RULES` exatamente conforme o contrato congelado em `CONTRACTS.md`.
2. Implementar `createLiveCutState`, `stepLiveCut` e `getLiveCutHudModel` sem DOM e sem Three.js:
   - Aquecimento inicial (`12s`) com `audience` sem drenar (protege Gate `G1`).
   - Ciclo fixo de corte (`16s`) eliminando o último carro ativo (`onTargetCarId`).
   - Janela de aviso (`5s` finais) emitindo `live_cut_warning_tick` apenas nas transições inteiras `5, 4, 3, 2, 1`.
   - Batata quente: sempre que `onTargetCarId` muda entre dois carros ativos, emitir `live_cut_target_swapped`.
   - Audiência fatal: `0%` encerra com `phase = "lost_audience"` e evento `live_cut_end`.
   - Trava anti-seca: quando `player` estiver a `> 110m` do rival mais próximo e `|curvature| < 0.008`, aplicar `audienceDrySpellFactor` (`0.25`) e expor `audienceDrySpell: true`.
   - Recarga por espetáculo lendo eventos explícitos (`duel_won`, `wall_hit`, `near_miss`, `apex_x`, `drift_mini_turbo`) **e** deltas defensivos nas flags existentes de `race.player` (`nearMissIds`, `apexXFlashTimer`, `overdriveTimer`, `driftCharge`).
   - Quando restam exatamente `2` carros ativos (`player` + 1 rival):
     - Transicionar para `phase = "final"`, `disableRubberBanding = true`, `finalRivalId = rival.id`.
     - Drenagem de audiência cai para `audienceFinalDrainPerSec` (`3.0%/s`).
     - Aplicar drenagem `SP Battle` proporcional ao vão acima de `spGapThresholdM` (`8m`), com teto `spDrainMaxPerSec` (`18%/s`).
     - Penalidade de `-10%` SP em `wall_hit` do jogador (ou do rival, se emitido).
     - Primeiro a `0%` encerra (`won` ou `lost_sp`) com `koHitstopTimer = 0.08`.
   - `getLiveCutHudModel` retorna `outcomeReason` com **≤ 4 palavras** em PT-BR (ex: `"Sinal caiu"`, `"Eliminado no corte"`, `"Derrota no duelo"`, `"Vitória ao vivo"`).
3. Cobrir em `test/v2-live-cut.test.mjs`:
   - Aquecimento não drena audiência.
   - Corte de `16s` elimina o último rival e transfere batata quente ao ultrapassar.
   - Jogador último ao zerar o corte → `lost_cut`.
   - Audiência em `0%` → `lost_audience`; trava anti-seca reduz drenagem para 25%.
   - `Overdrive` pausa drenagem e recarrega `+6%/s`.
   - Transição para `final` liga `disableRubberBanding = true`, `wall_hit` tira `10` SP, `0` SP dispara `won`/`lost_sp` e `koHitstopTimer`.
   - Nenhum estado fica `NaN` ou fora de `[0, 100]`.

## Verificação

```bash
node --test test/v2-live-cut.test.mjs
npm test
npx prettier --check src/v2/config/live-cut-rules.js src/v2/simulation/live-cut.js test/v2-live-cut.test.mjs
```

## Critério de pronto (DoD)

- Todos os testes passam, módulo 100% puro (zero DOM/Three.js), Prettier limpo.
- Registrar nota curta de handoff para `A2` e `C1` listando os nomes exatos de campos/flags usados de `race.player`.
