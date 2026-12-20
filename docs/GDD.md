# Game Design Document (GDD) — SECTOR 26

> **Resumo executivo:** _SECTOR 26_ é um jogo de corrida **simcade** para navegador que funde a tensão estratégica do **regulamento técnico da Fórmula 1 de 2026** (Aerodinâmica Ativa X/Z, divisão 50/50 ICE + MGU-K e Modo Ultrapassagem) com a elegância industrial, o ritmo arcade e a atmosfera crepuscular de **Ridge Racer Type 4**.

---

## 1. Visão e Pilares de Design

### 1.1 Identidade Central

| Pilar                               | Referência          | Como se manifesta no jogo                                                                                                                                           |
| ----------------------------------- | ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Estratégia em Tempo Real**        | Regulamento F1 2026 | Alternar entre **Modo Z** (curva / alta carga) e **Modo X** (reta / baixo arrasto) no momento exato define velocidade final e aderência.                            |
| **Drama Urbano & Elegância Y2K**    | Ridge Racer Type 4  | Pôr do sol costeiro em tons de azul profundo, vinho e laranja; HUD geométrico em grafite, ouro e marfim; sensação de design automotivo de grife.                    |
| **Simcade Acessível com Teto Alto** | Arcade técnico      | Qualquer jogador completa uma volta em segundos, mas frear tarde, usar vácuo, gerenciar bateria e trocar o modo aero na saída de curva gera segundos de ganho real. |
| **Leitura Orgânica da Pista**       | Automobilismo real  | Sem setas artificiais gigantes flutuando no meio da tela: o jogador lê a curva por placas de 150/100/50 m, zebras, marcas de frenagem e curvatura do traçado.       |

### 1.2 Público e Plataformas

- **Plataformas:** Navegadores desktop (teclado) e mobile retrato/paisagem (toque + giroscópio opcional).
- **Sessões:** Corridas curtas e intensas de **3 voltas** (~1,5 a 2,5 minutos por corrida), com rejogabilidade via Copa, troca de equipe, busca por melhor volta e ranking.

---

## 2. Loop Principal de Gameplay

1. **Seleção / Pré-corrida:** Escolha de equipe/pintura (e circuito na Copa), visualização do traçado e alinhamento no grid de 6 carros.
2. **Largada:** Sequência de 5 luzes vermelhas no pórtico — apagou, largou.
3. **Corrida (3 voltas):**
   - **Nas retas:** Ativar **Modo X**, buscar **vácuo** atrás dos rivais e administrar **ERS / Overtake Mode** para ganhar posição.
   - **Na freada:** Retornar ao **Modo Z** antes do ponto de tangência, frear forte para regenerar bateria (MGU-K) e evitar saída de frente ou travamento.
   - **Na curva:** Contornar usando o ápice e as zebras; saída limpa com tração progressiva e acionamento de ERS.
4. **Chegada e Feedback:** Classificação final, melhor volta, deltas de posição e opção direta de **Revanche** ou próxima etapa da Copa.

---

## 3. Mecânicas Centrais (Inspiração F1 2026)

### 3.1 Aerodinâmica Ativa: Modo Z vs. Modo X

Inspirado na substituição do DRS tradicional pelas asas móveis dianteira e traseira da F1 2026:

- **Modo Z (Cornering / Alta Carga — Padrão):**
  - Flaps dianteiro e traseiro fechados/angulados para máximo _downforce_.
  - Maior aderência lateral em média e alta velocidade; frenagem mais estável.
  - Maior arrasto aerodinâmico (menor velocidade máxima em reta).
- **Modo X (Straight-Line / Baixo Arrasto):**
  - Flaps dianteiro e traseiro abertos/planos, reduzindo drasticamente o arrasto.
  - Ganho expressivo de velocidade final em retas.
  - **Risco real:** Redução severa de _downforce_ dianteiro e traseiro. Entrar em curva rápida em Modo X provoca subesterço acentuado ou perda de traseira.

### 3.2 Unidade de Potência Híbrida (50/50) & ERS / Overtake Mode

- **Bateria ERS (`0%` a `100%`):**
  - **Consumo:** Acionar ERS entrega torque elétrico imediato de saída de curva e reta.
  - **Regeneração:** Freadas fortes convertem energia cinética em carga (proporcional à intensidade da frenagem e velocidade); desaceleração/coasting recupera uma fração menor.
- **Comportamento F1 2026 (Objetivo de Design):**
  - **Derating / Taper elétrico:** A entrega elétrica padrão reduz gradualmente em velocidades muito altas, obrigando o piloto a gerenciar energia na saída de curva e no meio da reta.
  - **Overtake Mode (Manual Override Mode):** Quando o carro perseguidor está a menos de **1,0 s** do carro à frente na zona/detecção, destrava potência elétrica sustentada em velocidades maiores para viabilizar a ultrapassagem sem depender de "DRS mágico".
  - **Sinalização diegética:** A lanterna traseira do carro sinaliza frenagem (vermelho intenso), boost/override (âmbar/pulso) e recuperação/harvesting (piscar rápido).

### 3.3 Vácuo (Slipstream)

- Seguir alinhado atrás de um carro (entre ~3 m e 36 m na mesma faixa lateral) reduz o arrasto aerodinâmico do perseguidor, facilitando aproximação para freadas e ultrapassagens.

### 3.4 Superfícies da Pista

| Superfície                  | Comportamento Físico                                                    | Feedback Visual e Sonoro                                  |
| --------------------------- | ----------------------------------------------------------------------- | --------------------------------------------------------- |
| **Asfalto**                 | Aderência nominal (`100%`)                                              | Rolagem limpa, marcas de pneu no limite                   |
| **Zebra (Kerb)**            | Leve queda de aderência (`~92%`) + vibração                             | Ruído grave rítmico e oscilação sutil de suspensão/câmera |
| **Escape (Runoff / Brita)** | Perda forte de aderência (`~52%`), arrasto elevado e teto de velocidade | Nuvem de poeira/brita, vibração e alerta visual           |
| **Barreira**                | Reflexão amortecida + perda de velocidade por atrito                    | Faíscas, impacto sonoro e shake proporcional à força      |

---

## 4. Equipes e Personalidades (Grid de 6 Carros)

Cada equipe possui identidade visual RRT4 própria (cor primária, secundária, detalhe, capacete e número) e comportamento de IA distinto (sem _rubber-banding_ artificial):

| Nº    | Equipe     | Cores Principais                      | Perfil de Pilotagem                                             |
| ----- | ---------- | ------------------------------------- | --------------------------------------------------------------- |
| `#01` | **Strada** | Prata / Grafite / Ouro                | Alta precisão, economiza ERS para retas, velocidade final forte |
| `#02` | **Vector** | Azul Marinho / Vermelho / Marfim      | Ritmo agressivo em reta, usa ERS para ataque direto             |
| `#05` | **Solare** | Ouro / Vermelho / Grafite             | Agressividade máxima, freia tarde e disputa espaço lado a lado  |
| `#07` | **Apex**   | Vermelho Racing / Marfim / Ouro       | Equilibrada (equipe-assinatura do jogador na capa)              |
| `#11` | **Ardent** | Laranja Pôr do Sol / Grafite / Marfim | Forte em frenagem e tração de saída de curva (_exit boost_)     |
| `#14` | **Kairo**  | Verde Petróleo / Marfim / Ouro        | Consistente, limpa e conservadora em disputas                   |

---

## 5. Pistas e Progressão

### 5.1 Circuito Aurora (Circuito Principal)

Traçado costeiro fechado (~1,85 km na versão protótipo 3D), estruturado em **3 setores com identidade visual própria**:

1. **Setor 1 — Grandstand:** Reta principal larga, pórtico de largada, arquibancadas e curva rápida de alta velocidade com _banking_.
2. **Setor 2 — Sunset Bridge:** Ponte elevada sobre o mar com pilastras, arcos estruturais e vista direta para o pôr do sol.
3. **Setor 3 — Harbor District:** Descida em zona de frenagem pesada até o hairpin do porto, túnel iluminado e chicane técnica de retorno à reta principal.

### 5.2 Copa Aurora (Estrutura de Campeonato)

- Campeonato em **3 etapas** (com expansão planejada na v2 para _Circuito Aurora_, _Port Meridian_ e _Skyline Express_).
- Pontuação por colocação nas 3 corridas + preservação de recordes de volta por pista e por setor.

---

## 6. Controles e Acessibilidade

### 6.1 Desktop (Teclado)

| Ação           | Tecla(s)                                       | Observação                                                         |
| -------------- | ---------------------------------------------- | ------------------------------------------------------------------ |
| Esterçar       | `←` / `→` ou `A` / `D`                         | Curva progressiva sensível à velocidade e retorno rápido ao centro |
| Acelerar       | `↑` / `W` _(ou Auto-Drive opcional)_           | Controle de tração/modulação na saída de curva na evolução 3D      |
| Frear          | `↓` / `S`                                      | Rampa progressiva de frenagem + regeneração ERS                    |
| Modo Aero X/Z  | `E` / `Shift` (alternar) ou `X` / `Z` (direto) | Alternância instantânea                                            |
| ERS / Overtake | `Espaço`                                       | Aciona potência elétrica enquanto houver carga                     |
| Câmera         | `C`                                            | Alterna entre _Chase_ e _Capô/T-Cam_                               |

### 6.2 Mobile (Toque & Giroscópio)

- Botões dedicados em áreas seguras (`env(safe-area-inset-*)`), `100dvh` e `touch-action: none`.
- Modo paisagem e retrato suportados, com opção de direção por inclinação (giroscópio) ou botões/arrasto.
- O menu oferece um treino solo de uma volta para experimentar controles e calibrar a inclinação sem rivais ou registro.
- As assistências ARCADE e GUIADO ajudam na recuperação para a pista e suavizam impactos; PRO preserva a simulação sem essas ajudas.

---

## 7. Áudio

- **Motor:** Síntese responsiva à RPM e trocas de 6+ marchas, com queda de giro realista na subida e _blip_ na redução.
- **Camada Elétrica (MGU-K):** Assovio harmônico sutil no acionamento de boost e na regeneração em frenagem.
- **Feedback Tátil:** Ruído filtrado de pneu proporcional ao _slip angle_ (avisa antes de rodar), vibração de zebra e fluxo de ar no Modo X.
- **Trilha Sonora (Meta):** Estética _acid jazz / breakbeat / house_ dos anos 90 inspirada na era PS1.

---

## 8. Versões no Repositório

- **Era Clássica (2D):** Implementada em `src/` e acessível via `play/index.html` (renderizador de projeção em Canvas 2D, tutorial, sandbox de física, telemetria e ranking Firebase/localStorage).
- **Evolução 3D (v2):** Implementada em `src/v2/` e acessível via `prototype/index.html` (Three.js + simulação física 3D determinística por comprimento de arco).
