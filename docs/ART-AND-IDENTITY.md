# Guia de Direção de Arte & Identidade — SECTOR 26

Este documento define as **regras visuais inegociáveis** do projeto para garantir que _SECTOR 26_ pareça um jogo autoral inspirado em **Ridge Racer Type 4** e **F1 2026** — e nunca um protótipo genérico de WebGL.

---

## 1. Paleta Oficial (RRT4 Industrial Sunset)

Definida em `src/v2/config/palette.js` e compartilhada com o CSS:

| Token             | Hex       | Uso                                                                                       |
| ----------------- | --------- | ----------------------------------------------------------------------------------------- |
| **Gold**          | `#FFB900` | Acento principal, posição, destaques de UI, linhas de largada e detalhes estruturais      |
| **Racing Red**    | `#E52222` | Modo X / alerta de aderência, luzes de largada, equipe Apex e perigo                      |
| **Ivory**         | `#F3EEDC` | Tipografia principal, faixas de pista e contraste limpo (evitar `#FFFFFF` puro estourado) |
| **Graphite**      | `#25252B` | Painéis sólidos de HUD, placas de distância, estruturas metálicas escuras                 |
| **Deep Blue**     | `#202C46` | Zênite do céu crepuscular, aço de pontes e fundos noturnos                                |
| **Dark Wine**     | `#593344` | Transição média do céu de fim de tarde                                                    |
| **Sunset Orange** | `#ED8956` | Horizonte solar, iluminação quente baixa e luzes de túnel                                 |
| **Petrol Green**  | `#17675E` | Indicador de Modo Z (alta carga) e equipe Kairo                                           |

---

## 2. Regras de HUD e UI (Anti-"Web App / SaaS")

### O que FAZER

- **Blocos gráficos duros:** cantos retos ou chanfrados, barras verticais de acento (`4px`), sombras sólidas deslocadas (`4px` em X/Y, como na versão 2D em `src/rendering/hud/battery-bar.js`).
- **Tipografia tabular condensada:** `Barlow Condensed` (ou equivalente condensada em itálico pesado para números grandes) com `font-variant-numeric: tabular-nums` para nada tremer.
- **ERS segmentado:** barra dividida em segmentos discretos (ex.: 10 blocos) com feedback claro de `BOOST` e `REGEN`.
- **Tela inicial com presença editorial:** fundo chapado em ouro/grafite ou cena 3D viva do grid/carro ao fundo, título forte e ações secas — preservando a linguagem de `src/rendering/screens/start-screen.js`.
- **Largada diegética:** priorizar as **5 luzes do pórtico** na pista em vez de banners gigantes cobrindo o centro da tela.

### O que PROIBIR

- Bordas arredondadas fofas (`border-radius: 12px+`), vidro embaçado (`backdrop-filter: blur(...)`) ou gradientes neon ciano/rosa estilo _synthwave_ genérico.
- Contadores de debug no HUD de corrida (`FPS`, `Draw Calls`, memória) visíveis por padrão.
- Barras de botões de ferramenta (`[C] Câmera`, `[R] Reiniciar`, `[M] Som`) e legendas de teclado gigantes coladas permanentemente na tela durante a corrida (mover para tela de pausa/ajuda ou mostrar brevemente no início).
- Modais escuros centralizados com parágrafos longos explicando as regras na tela inicial.

---

## 3. Regras de Renderização 3D (Anti-"Sopa de Primitivas")

1. **Veículos (`FormulaCar`):**
   - Devem ter silhueta reconhecível de monoposto **F1 2026**: bico afilado (`ExtrudeGeometry` ou malha esculpida), **Halo** no cockpit, _sidepods_ com entrada de ar e afunilamento traseiro, asas dianteira e traseira com **flaps móveis animados em ambos os eixos** no Modo X/Z, e pneus com perfil arredondado/calota.
   - Usar `PMREMGenerator` a partir do céu para gerar `scene.environment`, dando reflexo crepuscular real na pintura metálica/acetinada.
2. **Circuito e Barreiras:**
   - **Proibido** desenhar faixa tracejada de rodovia no centro do asfalto de circuito permanente.
   - O asfalto deve ter variação sutil de desgaste e linha emborrachada (_rubbering-in_) nas tomadas de curva.
   - Barreiras laterais devem ser contínuas, sem dentes/serrilhado nas transições de `runoff`, com leitura clara (guard-rail metálico / blocos de impacto / faixas de patrocinadores fictícios das equipes).
3. **Horizonte e Setores:**
   - **Proibido** usar `ConeGeometry` de baixa subdivisão como "montanha". Usar cordilheira contínua com ruído orgânico integrada ao nevoeiro (`FogExp2`).
   - Cada setor deve ser legível em movimento: arquibancadas com degraus e cobertura estrutural no S1, ponte com tirantes/pilastras sobre água texturizada no S2, e silhueta urbana/portuária + túnel com mudança de iluminação/exposição no S3.
4. **Partículas e Efeitos:**
   - **Proibido** usar `BoxGeometry` girando como fumaça ou poeira. Usar sprites/billboards suaves com gradiente radial para fumaça/brita e traços direcionais finos para faíscas e linhas de vento no Modo X / vácuo.

---

## 4. Direção de Áudio

- Evitar som contínuo de oscilador cru sem modulação.
- Diferenciar auditivamente:
  1. Trocas de marcha (corte breve + queda de giro + _downshift blip_);
  2. Atuação do **MGU-K** (frequência elétrica sutil);
  3. Mudança de fluxo aerodinâmico entre **Modo Z** e **Modo X**;
  4. Limite de aderência do pneu antes da perda total de controle.

---

## 5. Evolução Visual Autoral (Branding, Cenário Vivo & Showroom)

1. **Motorsport Branding Diegético (Universo RRT4):**
   - Inserir logomarcas e módulos publicitários fictícios das equipes (`STRADA`, `SOLARE`, `APEX`, `KAIRO`, `VECTOR`, `ARDENT`) e do campeonato (`SECTOR 26`) nas barreiras laterais, no pórtico de largada e nos painéis de pista.
   - Pinturas de carro com _livery_ real (faixas assimétricas nos _sidepods_, número na barbatana/tampa do motor e identidade na face traseira da asa).
2. **Silhueta F1 2026 & Autódromo Completo:**
   - **Halo** obrigatório no cockpit, **flaps dianteiro e traseiro** animados em conjunto no Modo X/Z, e LED de estado aerodinâmico na _T-Cam_ acima do capacete.
   - Linha de chegada quadriculada real, caixas brancas de grid na largada e painéis LED de sinalização nas curvas principais.
3. **Coesão de Cenário Costeiro:**
   - Borda de cais/concreto separando o terreno da água (evitando a impressão de "disco verde flutuando no mar").
   - Prédios do _Harbor District_ com textura emissiva de janelas acesas ao entardecer e luzes de topo nos guindastes.
   - Ponte do Setor 2 com tirantes diagonais (estaiada) e reflexo solar dinâmico na água (_sun glitter path_).
4. **Showroom de Equipes na Tela Inicial:**
   - Câmera orbitando em ângulo baixo 3/4 dianteiro ao redor do carro selecionado, acompanhada de ficha técnica editorial (código da equipe, barras secas de perfil e minimapa vetorial do circuito).
5. **Cola Visual (Tipografia & Glow Controlado):**
   - Unificar a tipografia condensada (`Barlow Condensed`) também nas texturas 3D de placas e números (evitando fallback genérico `sans-serif`).
   - Halo aditivo sutil apenas nos emissivos quentes (lanternas, semáforo, luzes de túnel e sol poente), sem neon borrado.
