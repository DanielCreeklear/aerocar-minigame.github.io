# Metodologia Científica & Gates de Validação (Sem Humanos)

> **Limite honesto:** nenhum framework acadêmico ou simulação com bots prova que um jogo vai **viralizar**, ser **engraçado** ou causar **arrepio**. Eles detectam com alta confiabilidade **por que jogos falham**: sobrecarga mental, injustiça, ausência de agência, tédio, frustração inicial e ambiguidade visual.

---

## 1. Pilares Científicos Utilizados

| Framework                 | Referência                                                                                      | Aplicação prática no SECTOR 26                                                                                                                          |
| ------------------------- | ----------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **MDA**                   | Hunicke, LeBlanc & Zubek (2004)                                                                 | Garantir ligação causal _Mecânica → Dinâmica → Estética_ (`CORTE AO VIVO`: _Sensation/Challenge/Fantasy_; `Volta 8`: _Discovery/Challenge/Fellowship_). |
| **PENS (SDT)**            | Ryan, Rigby & Przybylski (2006)                                                                 | Avaliar **Competência** (erro justo, zero morte seca), **Autonomia** (risco vs segurança) e **Relacionamento** (Boss, pôster/link).                     |
| **Flow**                  | Csikszentmihalyi (1990); Chen (2006/2007)                                                       | Calibrar drenagem/cortes em rampa para evitar _Ansiedade_ nos primeiros 12–15s e _Tédio_ no meio da corrida.                                            |
| **Carga Cognitiva (CLT)** | Sweller (1988); limite ~4 _chunks_ (Cowan)                                                      | Em retrato `390×844`, `CORTE AO VIVO` oculta `tempo/melhor/volta/sector-split` e consolida Audiência + Corte em **1 barra mestre**.                     |
| **Heurísticas de Jogos**  | HEP (Desurvire et al., 2004); PLAY (Desurvire & Wiberg, 2009); Pinelle, Wong & Stach (CHI 2008) | Consistência do estado Normal no `Volta 8` (zero flicker/bug parecer anomalia), feedback claro pós-erro (≤ 5 palavras) e alvos de toque ≥ 44px.         |
| **Playtest Automatizado** | Zook et al. (FDG 2015); PlayCraft (2026)                                                        | 3 personas simuladas (`Novato`, `Médio`, `Bom`) via Monte Carlo em Node.js puro medindo _learning slope_, _close calls_ e justiça.                      |

---

## 2. Gates Numéricos — `CORTE AO VIVO` (`A2` executa)

Mínimo **300 runs simuladas** (100 × `Novato`, 100 × `Médio`, 100 × `Bom`) usando o motor real `src/v2/simulation/` + `src/v2/simulation/live-cut.js`.

| Gate   | Critério **PASS**                                                                            | O que previne                                 | Ação se **FAIL**                                             |
| ------ | -------------------------------------------------------------------------------------------- | --------------------------------------------- | ------------------------------------------------------------ |
| **G1** | `Novato` morre com `< 15s` em **`< 5%`** das runs                                            | Ansiedade / frustração imediata               | Aumentar `warmupSec` ou baixar `audienceDrainPerSec` inicial |
| **G2** | Taxa de chegada à Final 1v1: `Novato < Médio < Bom` com **delta ≥ 20 p.p.** entre níveis     | Falta de **Competência** (sorte > habilidade) | Reajustar bônus de `near_miss`, `drift` e `apex_x`           |
| **G3** | **`0%`** de mortes por audiência sem oportunidade de recarga nos últimos `4s`                | Morte injusta ("seca")                        | Ajustar `audienceDrySpellFactor` e `drySpellRivalDistM`      |
| **G4** | **`30%–65%`** dos cortes do bot `Médio` decididos por **`< 1.2s`** ou **`< 15m`**            | Tédio (fácil demais) ou impossibilidade       | Ajustar `cutIntervalSec` ou ritmo dos rivais                 |
| **G5** | Duração média de uma run vencedora entre **`75s` e `115s`**                                  | Longa demais para mobile / curta demais       | Ajustar `cutIntervalSec` / `warmupSec`                       |
| **G6** | Na Final 1v1 (`SP Battle`), bot `Bom` vence entre **`45%` e `75%`** (com rubber-banding OFF) | Boss trivial ou impossível                    | Ajustar `spDrainPerMeter` e `spWallHitPenalty`               |

---

## 3. Gates Heurísticos & Visuais — `Volta 8` (`A2` + `C1` executam)

| Gate                             | Critério **PASS**                                                                                             | Quem verifica                        |
| -------------------------------- | ------------------------------------------------------------------------------------------------------------- | ------------------------------------ |
| **H1 — Normal Determinístico**   | 2 voltas normais consecutivas têm diretivas 100% idênticas (`anomalyId === null`, todos overrides em default) | `A2` (unit) + `C1` (screenshot diff) |
| **H2 — Visibilidade em Retrato** | Todas as 12 anomalias são legíveis por **≥ 2.5s** na câmera `chase` padrão em **`390×844`**                   | `C1` (captura real browser)          |
| **H3 — Justiça no Mudo**         | `100%` das anomalias (inclusive `silence_heartbeat`) possuem pista visual explícita                           | `A3`/`A2` (test) + `C1` (visual)     |
| **H4 — Feedback Pós-Erro**       | Todo reset retorna `messagePt` com **≤ 5 palavras** explicando a anomalia ou `"Era normal"`                   | `A3` + `A2` (test)                   |
| **H5 — Orçamento Mobile**        | Anomalia mais pesada adiciona **`≤ 3` draw calls** e `0` erros WebGL/GLSL/JS                                  | `C1` (runtime browser)               |

---

## 4. Critério de Pausa / Corte (Anti-Feature-Creep)

Se após 2 rodadas de ajuste:

- `CORTE AO VIVO` falhar em **G1** ou **G3**, suavizar a audiência fatal (ex: cair a 0% aplica perda severa de velocidade/aviso crítico em vez de insta-kill) e registrar a mudança.
- Alguma anomalia da `Volta 8` parecer bug gráfico em captura `390×844`, **remover ou substituir** em vez de publicar meia-boca.
