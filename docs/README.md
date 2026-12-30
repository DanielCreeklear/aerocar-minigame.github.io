# Documentação — SECTOR 26

Esta pasta centraliza os documentos de design, direção de arte e arquitetura do **SECTOR 26**.

## Documentos versionados

- [GDD.md](./GDD.md) — **Game Design Document**: visão, pilares, regras inspiradas na F1 2026, sistemas de corrida, pistas, equipes, progressão e controles.
- [ART-AND-IDENTITY.md](./ART-AND-IDENTITY.md) — **Guia de Direção de Arte & Identidade**: paleta Ridge Racer Type 4, regras de HUD/UI, iluminação, materiais 3D e critérios anti-genérico.
- [ARCHITECTURE.md](./ARCHITECTURE.md) — **Arquitetura Técnica**: separação entre a Era Clássica (2D em `src/`) e a evolução 3D (`src/v2/` + `prototype/`), contratos de dados, testes e build.
- [plans/two-new-modes/README.md](./plans/two-new-modes/README.md) — **Plano Multiagente (`CORTE AO VIVO` & `Volta 8`)**: contratos congelados, gates científicos (`G1–G6`, `H1–H5`) e 7 pacotes independentes em 3 ondas para execução paralela.

## Contexto local para IAs (`docs/ai-context/`)

A subpasta `docs/ai-context/` é **ignorada pelo Git** (`.gitignore`) e serve como espaço de trabalho local para auditorias, planos temporários, críticas visuais e diretrizes de melhoria contínua para agentes de IA sem poluir o histórico público do repositório.
