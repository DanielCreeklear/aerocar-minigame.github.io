# Tarefa `B1` — Áudio de Tensão & SFX dos 2 Modos

- **Onda:** 1 (100% paralela)
- **Branch sugerida:** `feat/two-modes-b1`
- **Dependências:** nenhuma (segue `CONTRACTS.md`)
- **Referências obrigatórias:** [CONTRACTS.md](../CONTRACTS.md#4-contrato-b1--srcv2audiomode-sfxjs)

## Propriedade exclusiva de arquivos

**Criar/editar APENAS:**

- `src/v2/audio/mode-sfx.js`
- `test/v2-mode-sfx.test.mjs`

**Proibido tocar:** `engine-audio.js`, `audio-sfx.js`, `main.js`, qualquer arquivo de outros agentes. _(O `C1` plugará `createModeSfx` dentro de `engine-audio.js` / `main.js`.)_

## Escopo

1. Implementar `createModeSfx({ getContext, getBus, isMuted })` seguindo **Web Audio API** limpa, sem depender de arquivos externos:
   - `playCutCountdownTick(secondsLeft)`: bip seco crescente de `5` até `1` (sem clipping, estilo transmissão de TV / _Round 6_).
   - `playTargetSwapped()`: impacto curto grave + clique metálico ao passar a "batata quente".
   - `playRivalEliminated()`: corte seco de áudio estilo _broadcast cut_.
   - `playAudienceRecharge(source)`: micro-chime harmônico discreto, escalado por `source` (`duel_won` mais presente que `apex_x`).
   - `playSignalLost()`: burst curto de ruído filtrado (`<= 0.45s`) + queda de tom (sem estourar volume).
   - `playSpKo()`: impacto sub + acorde metálico curto para `K.O.` na final 1v1.
   - `playVolta8Correct()`: confirmação minimalista e limpa.
   - `playVolta8Reset()`: estática curta (`0.35s`) estilo fita/TV desligando.
   - `playHeartbeatPulse(intensity = 1)`: dois pulsos graves suaves (`lub-dub`) para `silence_heartbeat`.
   - `dispose()`: limpa timers/nós pendentes.
2. Diretrizes anti-AI-slop de áudio:
   - Nada de "laser sci-fi" estridente ou seno puro sem envelope.
   - Todos os sons passam por `getBus()` (respeitam slider de SFX e `isMuted()`), com ataque/release suaves para evitar cliques.
   - Tratamento seguro se `getContext()` retornar `null` (Node/SSR/autoplay bloqueado).
3. Cobrir em `test/v2-mode-sfx.test.mjs` com `AudioContext` mockado:
   - Todas as 9 funções não lançam erro com contexto `null` ou `isMuted() === true`.
   - Com contexto mockado, cada cue agenda osciladores/buffers válidos e respeita `stop()` finito.
   - `playCutCountdownTick(1)` usa frequência mais alta que `playCutCountdownTick(5)`.

## Verificação

```bash
node --test test/v2-mode-sfx.test.mjs
npx prettier --check src/v2/audio/mode-sfx.js test/v2-mode-sfx.test.mjs
```

## Critério de pronto (DoD)

- Testes verdes, sem dependências externas, sem áudio estridente ou sem envelope, Prettier limpo.
