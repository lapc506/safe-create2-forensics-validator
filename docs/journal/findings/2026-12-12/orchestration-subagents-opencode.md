# Hallazgo: orquestación /subagents-opencode 2026-12-12 — evidencias versionadas

- **Fecha:** 2026-12-12
- **Casos:** paridad de toolchain CI/local, wizard UI con firma local, defectos del flujo real de recuperación BSC, convenciones Solidity/BSC en better-toolkits.
- **Origen:** rondas de workers TUI (herdr) sobre los slices ci-toolchain,
  ui-wizard, btk-solidity y btk-dogfood. Sus evidencias se versionan verbatim
  en este journal; este finding ata cada archivo a sus commits y a su
  verificación, y resume el ledger de la orquestación.

---

## 1. Mapa evidencia → slice → commits

| Archivo en este journal | Slice / ronda | Commits resultantes |
|---|---|---|
| `evidence-ci-toolchain.md` | ci-toolchain (ronda 1): pineo Foundry 1.10.1, Slither 0.11.6, Python, Node, pnpm | `9e86ec2` |
| `evidence-ci-fixloop.md` | ronda 2: EACCES de contenedor + fetch por SHA (preexistentes) | `0dcbc5e` |
| `evidence-ci-fixloop2.md` | ronda 3: repo sha256 vs `git init` sha1 del runner | `b25fcb1` |
| `evidence-ci-fixloop3.md` | ronda 4: PATH de foundryup según XDG + fixes cast `--offline`/`--broadcast` | `a6624a4` |
| `evidence-ci-fixloop4.md` | ronda 5: `vm.startBroadcast` en Execute (el flag CLI solo no transmite) | `3fc03e2` |
| `evidence-ci-fixloop5.md` | ronda 6: Python 3.14.4 inexistente para Ubuntu 26.04 → línea `3.14` | `616f3cb` |
| `evidence-ui-wizard.md` | ui-wizard: wizard 5 pasos, wallet read-only, handoff local; destapó los defectos de cast/execute | `beda501` |
| `evidence-ui-followup.md` | ui-wizard ronda 2: textos alineados al flujo corregido (`BROADCASTER_PRIVATE_KEY`) | `0805e65` |

Las dos evidencias de better-toolkits viven en **ese** repo, junto a su change
(PR #199, rama `platform/solidity-bsc`):
`openspec/changes/add-conventions-solidity-bsc/evidence/evidence-btk-solidity.md` y
`evidence-btk-dogfood.md` (`b3792c0e`, `2b96217f`).

## 2. Verificación final (controller, no los workers)

- CI real sobre `616f3cb`: run 49054956642, **5/5 PASS** (checks, replay BSC,
  security-audit Slither, ui, docker-build). Las cinco capas de CI se cerraron
  en orden: EACCES → fetch-por-SHA → mismatch sha1/sha256 → PATH XDG de
  foundryup → build de Python exacto inexistente en Ubuntu 26.04.
- Tests locales re-corridos por el controller en cada ronda aceptada:
  `forge fmt --check`, build, 10 unit/fuzz, replay BSC, `make security-audit`
  (101 detectores, 0 hallazgos tras excluir solo `solc-version`, justificado en
  `security-audit-slither-solc076.md`), `pnpm build` de la UI.
- Flujo real: dry-checks con firma dummy abortan en simulación (GS026) en ambos
  modos; la transmisión real **no** se ejecutó (exige firma válida del owner y
  cuenta de difusión fondeada del operador).

## 3. Hallazgos de fondo que estas evidencias dejan

1. El repo remoto es object-format **sha256**: cualquier `git init` pelado en CI
   nace sha1 y el fetch aborta. Fijarlo por checkout (`GIT_DEFAULT_HASH=sha256`).
2. `cast wallet sign --offline` no existe en Foundry v1.10.1 y
   `cast parse-rpc-json` tampoco: comandos "de manual" que el toolchain fijado
   rechaza. Verificar contra el binario pineado, no contra memoria.
3. `forge script --broadcast` sin `vm.startBroadcast` en el script no transmite
   nada: el flag solo no basta.
4. El instalador de foundryup ubica el binario según `XDG_CONFIG_HOME`
   (`~/.config/.foundry/bin` en runners) ≠ `~/.foundry/bin` local.
5. Los builds exactos de Python por parche dependen de la imagen del runner
   (`ubuntu-latest` = 26.04): la paridad exigible ahí es por línea menor.

## 4. Residuales abiertos (declarados, no ocultos)

- Corrida real de recuperación por Juan Carlos en su localhost (firma local +
  broadcast): pendiente del operador, fuera del alcance del agente.
- Varianza de parche Python en CI (línea 3.14.x vs 3.14.4 local) y de host RPC
  entre Makefile (`bsc-dataseed.binance.org`) y CI (`bsc-dataseed.bnbchain.org`).
- StS residual en targets no tocados del Makefile (`podman-cache`,
  sonda de `podman-simulate-bsc-fork`): ver §8 de `ci-toolchain-parity.md`.
- Dogfood de better-toolkits sin ejercitar Soldeer (R3) ni firma Safe en
  browser (R5/R9/R11): el record sigue `draft`.

## 5. Reestructura hexagonal (ronda posterior, sin commit del worker)

- `evidence-hexagonal-restructure.md`: el repo se remodeló como monorepo
  Clean + Hexagonal (`contracts/core|ports|adapters` + `app/src/core|ports|
  adapters`) sin cambios de comportamiento. Matriz verde ejecutada por el
  worker: fmt/build (entity 1,929 B, bytecode idéntico salvo hash de
  metadata), 10/10 unit+fuzz, replay BSC 1/1, dry-checks Prepare/Validate y
  Execute→GS026 en simulación, Slither 0 hallazgos (scope histórico),
  `podman build` + `make podman-test`, UI `pnpm build`, YAML válido y greps
  de rutas viejas/dependencias limpios en archivos vivos. Queda en el working
  tree para revisión, commit y CI real del controller.

## 6. Cuenta de difusión fondeada (explicación al usuario, versionada)

- `broadcaster-funded-account.md`: por qué la recuperación necesita una
  cuenta fondeada con BNB si la autorización viene de la firma del owner
  (firmar ≠ entregar; el Safe valida la firma sin importar el sender en
  v=27/28; la wallet owner tenía 0 BNB verificados on-chain el 2026-12-12).
  Incluye la evaluación honesta de la referencia externa
  worldcoin/developer-portal#1730: mismo patrón de recuperación, pero nada
  sobre gas/difusión (sin respuestas). El runbook del `README.md` raíz
  enlaza a ese finding.
