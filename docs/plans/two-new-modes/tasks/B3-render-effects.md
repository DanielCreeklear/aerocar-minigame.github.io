# Tarefa `B3` — Controladores Visuais 3D (Zero Rebuild Estático)

- **Onda:** 1 (100% paralela)
- **Branch sugerida:** `feat/two-modes-b3`
- **Dependências:** nenhuma (segue `CONTRACTS.md`)
- **Referências obrigatórias:** [CONTRACTS.md](../CONTRACTS.md#6-contrato-b3--controladores-visuais-3d-zero-rebuild-de-merge), [VALIDATION.md](../VALIDATION.md#3-gates-heurísticos--visuais--volta-8-a2--c1-executam)

## Propriedade exclusiva de arquivos

**Criar/editar APENAS:**

- `src/v2/rendering/live-cut-visuals.js`
- `src/v2/rendering/volta8-visuals.js`
- `test/v2-mode-visuals-contract.test.mjs`

**Proibido tocar:** `circuit-3d.js`, `tunnel-structures.js`, `mesh-optimizer.js`, `environment-3d.js`, `renderer-3d.js`, `formula-car-3d.js`. _(Não tocar no merge estático nem misturar `rainCylinder` com `broadcastRainLayer`!)_

## Escopo

1. **`src/v2/rendering/live-cut-visuals.js`:**
   - Grupo dinâmico `"live-cut-fx"` com **`<= 3` draw calls extras**:
     - Anel baixo no chão (`RingGeometry`, sem sombra, `depthWrite: false`) sob o carro `onTargetCarId`, pulsando vermelho broadcast apenas quando `warningActive` ou em corte. _(Sem cone flutuante gigante!)_
     - Pulso suave de alerta quando `isPlayerOnTarget === true`.
   - `setActive(bool)`, `update({ model, cars, dt })`, `dispose()` (descartando todas as geometrias/materiais/texturas).
2. **`src/v2/rendering/volta8-visuals.js`:**
   - Grupo dinâmico `"volta8-fx"` mantendo **≤ 3 draw calls extras** ativos simultaneamente (Gate `H5`):
     - **Portão binário pintado na reta inicial** (amostras de `track.samples` em torno de `s = 0`): faixa esquerda (`d < 0`) verde fosco + faixa direita (`d >= 0`) vermelha fosca, com largura baseada em `sample.width` real (`13.5–15.0m`), em `y + 0.04` com `polygonOffset` para evitar z-fighting.
     - **Decal `checker_grid`**: plano acompanhando spline da reta inicial com textura procedural P&B xadrez (`CanvasTexture` só quando no browser, fallback seguro em Node).
     - **Clone espelhado (`mirror_clone`)**: carcaça F1 simplificada (1–2 draw calls, sem sombras) posicionada ~12m atrás do jogador usando buffer circular de `(x, y, z, yaw)` com atraso de `~0.4s`.
   - `getEnvOverrides(directives)`: retorna exatamente `{ rainTint, rainDirection, rainForceActive, skyMode }` com **reset 100% neutro** quando `directives.anomalyId === null` (Gate `H1`).
   - `dispose()` completo.
3. **`test/v2-mode-visuals-contract.test.mjs`:**
   - Rodável em Node.js puro com Three.js:
     - Verificar que `live-cut-fx` tem `<= 3` draw calls/meshes visíveis.
     - Verificar que `volta8-fx` em `aurora-prototype` gera geometrias válidas (sem `NaN`, largura positiva, `y` acima do asfalto).
     - Verificar que `getEnvOverrides({ anomalyId: null, ... })` retorna `{ rainTint: null, rainDirection: 1, rainForceActive: false, skyMode: null }` (Gate `H1`).
     - Verificar `dispose()` sem exceções.

## Verificação

```bash
node --test test/v2-mode-visuals-contract.test.mjs
npm test
npx prettier --check src/v2/rendering/live-cut-visuals.js src/v2/rendering/volta8-visuals.js test/v2-mode-visuals-contract.test.mjs
```

## Critério de pronto (DoD)

- Testes verdes, zero `NaN` nas malhas, ≤ 3 draw calls extras, Prettier limpo.
