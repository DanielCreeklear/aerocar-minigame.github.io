# Tarefa `A3` — Simulação Pura `Volta 8`

- **Onda:** 1 (100% paralela)
- **Branch sugerida:** `feat/two-modes-a3`
- **Dependências:** nenhuma
- **Referências obrigatórias:** [CONTRACTS.md](../CONTRACTS.md#3-contrato-a3--volta-8), [VALIDATION.md](../VALIDATION.md#3-gates-heurísticos--visuais--volta-8-a2--c1-executam)

## Propriedade exclusiva de arquivos

**Criar/editar APENAS:**

- `src/v2/config/volta8-anomalies.js`
- `src/v2/simulation/volta8.js`
- `test/v2-volta8.test.mjs`

**Proibido tocar:** `tracks/`, `circuit-3d.js`, `main.js`, `race/index.html`, qualquer arquivo de outros agentes.

## Escopo

1. Cadastrar em `VOLTA8_ANOMALIES` exatamente as **12 anomalias congeladas** em `CONTRACTS.md` (NÃO reintroduzir câmera inclinada `#6` nem portão invertido `#12`).
   - Todas devem ter `labelPt` com **≤ 5 palavras** em PT-BR (Gate `H4`).
   - Todas devem ter `minVisibleSec >= 2.5` (base para Gate `H2`).
   - `silence_heartbeat` deve marcar `requiresVisualCueForMute: true` (Gate `H3`).
2. Implementar `createVolta8State`, `evaluateVolta8Gate`, `stepVolta8` e `getVolta8VisualDirectives`:
   - RNG determinístico quando `seed`/`rng` for fornecido.
   - `~65%` anomalia / `~35%` normal (`VOLTA8_CONFIG`).
   - Nunca repetir a mesma anomalia enquanto ainda houver anomalias não vistas na run.
   - Faixa esquerda (`playerLateralD < 0`) = `NORMAL`; faixa direita (`playerLateralD >= 0`) = `ANOMALIA`.
   - Acerto avança `lapIndex` (`0 → 8`; acertar da volta `7` para `8` vence com `status = "won"`).
   - Erro zera `lapIndex = 0`, ativa `status = "resetting"` por `resetFreezeSec` (`0.45s`) e preenche `messagePt` com o `labelPt` da anomalia ou `"Era normal"`.
   - `getVolta8VisualDirectives(state)`: quando `activeAnomalyId === null`, **todos** os overrides voltam ao padrão neutro (`null` / `1` / `false`) para garantir o Gate `H1`.
3. Cobrir em `test/v2-volta8.test.mjs`:
   - Exatamente 12 anomalias únicas, todas com `labelPt` ≤ 5 palavras.
   - Nenhuma anomalia contém camera roll ou portão invertido.
   - Duas voltas normais seguidas retornam diretivas `deepStrictEqual` (Gate `H1`).
   - Nenhum ID se repete antes de esgotar o pool de 12.
   - Faixa esquerda acerta Normal / erra Anomalia; faixa direita acerta Anomalia / erra Normal.
   - Acerto na volta 7 → `status === "won"`.
   - `silence_heartbeat` retorna `muteEngineWithHeartbeat: true`.

## Verificação

```bash
node --test test/v2-volta8.test.mjs
npm test
npx prettier --check src/v2/config/volta8-anomalies.js src/v2/simulation/volta8.js test/v2-volta8.test.mjs
```

## Critério de pronto (DoD)

- Todos os testes passam, módulo 100% puro (zero DOM/Three.js), Prettier limpo.
