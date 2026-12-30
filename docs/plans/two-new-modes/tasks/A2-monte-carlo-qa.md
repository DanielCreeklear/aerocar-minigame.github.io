# Tarefa `A2` — Validação Científica Monte Carlo (`G1–G6` & `H1/H3/H4`)

- **Onda:** 2 (depende de `A1` e `A3`)
- **Branch sugerida:** `feat/two-modes-a2`
- **Dependências:** `A1` (`live-cut-rules.js`, `live-cut.js`) e `A3` (`volta8-anomalies.js`, `volta8.js`)
- **Referências obrigatórias:** [VALIDATION.md](../VALIDATION.md)

## Propriedade exclusiva de arquivos

**Criar/editar APENAS:**

- `scripts/validate-new-modes.mjs`
- `test/v2-mode-gates.test.mjs`
- _(Apenas se algum gate `G1–G6` falhar: calibrar números em `src/v2/config/live-cut-rules.js`, documentando antes/depois no commit.)_

## Escopo

1. Construir `scripts/validate-new-modes.mjs` (Node.js puro, sem browser):
   - Simular **300 corridas de `CORTE AO VIVO`** (100 × `Novato`, 100 × `Médio`, 100 × `Bom`) usando o motor real (`createTrack`, `createRace`, `stepRace`, `createLiveCutState`, `stepLiveCut`) distribuídas entre as 5 pistas (`20` runs por pista por persona).
   - Definir 3 personas simples com ruído determinístico (seed fixa):
     - `Novato`: erra `X/Z` ~55% do tempo, quase não usa drift/ERS, esterço tardio.
     - `Médio`: acerta `X/Z` ~75%, usa ERS em retas.
     - `Bom`: acerta `X/Z` ~92%, usa drift em curvas fechadas, busca vácuo e `Overdrive`.
   - Imprimir tabela Markdown com o resultado exato (`PASS` / `FAIL`) de **G1–G6**:
     - `G1`: `Novato` morre `< 15s` em `< 5%`.
     - `G2`: Final 1v1 `Novato < Médio < Bom` (delta ≥ 20 p.p.).
     - `G3`: `0%` morte por audiência sem oportunidade de recarga nos últimos `4s`.
     - `G4`: `30%–65%` dos cortes do `Médio` decididos por `< 1.2s` ou `< 15m`.
     - `G5`: Run vencedora média entre `75s` e `115s`.
     - `G6`: `Bom` vence `SP Battle` entre `45%` e `75%` (rubber-banding OFF).
   - Executar checagens automáticas da `Volta 8`:
     - `H1`: 2 voltas normais consecutivas têm diretivas idênticas.
     - `H3`: `silence_heartbeat` exige pista visual explícita.
     - `H4`: 100% dos erros produzem `messagePt` ≤ 5 palavras.
   - Retornar exit code `0` apenas se todos os gates passarem (ou listar claramente quais falharam).
2. Adicionar `test/v2-mode-gates.test.mjs` com versão rápida (ex: 30 runs = 10 por persona) garantindo que nenhum PR futuro regrida os gates críticos (`G1`, `G3`, `H1`, `H3`, `H4`).

## Verificação

```bash
node scripts/validate-new-modes.mjs
node --test test/v2-mode-gates.test.mjs
npx prettier --check scripts/validate-new-modes.mjs test/v2-mode-gates.test.mjs
```

## Critério de pronto (DoD)

- Relatório numérico real dos 300 runs registrado na descrição do commit/PR.
- Se `G1` ou `G3` continuar falhando após 2 ajustes de parâmetros, sinalizar explicitamente no handoff para `C1` (conforme critério de pausa em `VALIDATION.md`).
