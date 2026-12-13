# Hallazgo: paridad de toolchain CI/local

- **Fecha:** 2026-12-12
- **Caso:** Recuperación de USDC (Juan Carlos Marín Fallas) en BNB Smart Chain
- **Alcance:** `.github/workflows/test.yml`, `Makefile` (solo `FOUNDRY_IMAGE` y
  el target `security-audit`), `Dockerfile`. Sin cambios en `app/**`, `src/**`,
  `test/**`, `script/**`, `foundry.toml` ni `remappings.txt`.
- **Invariante (BDD):** Given los mismos lockfiles y versiones pineadas en local
  y en CI, Then `forge fmt --check`, `forge build`, los tests unit/fuzz, el
  replay BSC y el audit Slither producen el mismo veredicto pass/fail en ambos
  lados.

---

## 1. Tabla local vs CI

| Herramienta | Local (verificado) | CI antes | CI después (pineado) |
|---|---|---|---|
| forge / cast / anvil | `1.10.1` (commit `7c15a1dd0ca75f2b4d6d7961ac55aacbe5cf6378`) | imagen `ghcr.io/foundry-rs/foundry:latest` (checks, replay), `foundryup` sin pin, `Dockerfile`/`Makefile` con `:latest` | imagen `ghcr.io/foundry-rs/foundry:v1.10.1` en checks, replay, `Dockerfile` y `FOUNDRY_IMAGE`; `foundryup --install v1.10.1` en security-audit |
| slither | `0.11.6` (pipx, `~/.local/bin/slither`) | `pipx install slither-analyzer` (sin versión) | `pipx install slither-analyzer==0.11.6` |
| python3 | `3.14.4` (`/usr/bin/python3`) | `3.12` (setup-python) | `3.14.4` exacto (setup-python) |
| node | `v26.8.2` | — (sin job UI) | job `ui`: setup-node `26.8.2` |
| pnpm | `12.16.1` | — (sin job UI) | job `ui`: `npm install --global pnpm@12.16.1` + `pnpm install --frozen-lockfile` |

Versiones auxiliares locales registradas (no pineadas en CI porque no forman
parte de ningún job): pipx `1.8.0`, podman `5.7.0`, docker `29.7.2`,
foundryup (herramienta) `2.0.0`.

## 2. Verificaciones previas al pineo (sin inventar tags)

- **Tag de imagen `v1.10.1`:** `podman manifest inspect
  ghcr.io/foundry-rs/foundry:v1.10.1` salió exit 0 con un índice OCI
  (multi-arch amd64/arm64). El tag existe; recién entonces se pineó.
- **Sintaxis de `foundryup`:** `--help` muestra `-i, --install <VERSION>`
  («Install a specific version from built binaries») y `-V, --version`
  (imprime la versión *de foundryup*, `2.0.0`, no el pin a instalar). Corrida
  real: `foundryup --install v1.10.1` exit 0, verificó la atestación
  Sigstore y dejó `forge Version: 1.10.1` (mismo commit SHA local). Esa es la
  forma usada en CI.
- **Python `3.14.4`:** el manifest de `actions/python-versions` contiene la
  versión `3.14.4` con builds `linux-22.04-x64` y `linux-24.04-x64`, así que
  setup-python puede resolver el parche exacto. **No hay varianza residual de
  parche en Python.** (Si solo hubiera `3.14.x` se habría pineado `3.14` y
  documentado la varianza; no hizo falta.)
- **Node `v26.8.2`** existe en el índice de distribuciones de nodejs.org y
  **`pnpm@12.16.1`** existe en el registry de npm. Ambos exactos son
  resolubles por setup-node / npm respectivamente.

## 3. Cambios

- `test.yml`: imagen `v1.10.1` en `checks` y `replay`; `python-version: '3.14.4'`;
  `slither-analyzer==0.11.6`; `foundryup --install v1.10.1`. Nuevo job `ui`
  pineado (ver §4).
- `Makefile`: `FOUNDRY_IMAGE ?= ghcr.io/foundry-rs/foundry:v1.10.1`. Target
  `security-audit` corregido según StS (ver §5).
- `Dockerfile`: `FROM ghcr.io/foundry-rs/foundry:v1.10.1`.
- `slither.config.json`: **sin cambios**. La paridad no lo exige: local y CI
  consumen el mismo archivo vía `--config slither.config.json`, y el binario
  pineado (Slither 0.11.6 + Forge 1.10.1) es el que cambia.

## 4. Decisión node/pnpm: (a) job `ui` pineado

`app/package.json` no tiene campo `packageManager` y sí existe
`pnpm-lock.yaml`, así que la versión de pnpm se pinea explícitamente en el
workflow (`pnpm@12.16.1`, sin action extra de terceros) y el install es
`--frozen-lockfile` (DPC: el lockfile commiteado es la fuente de verdad). El
job imprime `node --version && pnpm --version` para evidenciar la paridad en
el log de CI. Precondición verificada en local con las versiones exactas:
`pnpm install --frozen-lockfile` exit 0 y `pnpm run build` exit 0.
Residual: el job `ui` no usa caché del store de pnpm (solo afecta tiempos,
no el veredicto).

## 5. Corrección StS en `security-audit`

Antes: las sondas `command -v` y el `forge soldeer install` del target
descartaban sus streams al dispositivo nulo y enmascaraban el fallo de
instalación (`|| true`). Después:

- Sondas por **captura en variable**:
  `@test -n "$$(command -v slither)" || …` (misma semántica exit, sin descartar
  streams).
- `forge soldeer install 2>&1 | tee security-audit.log` con
  `set -o pipefail`: stdout+stderr combinados a un sink de log visible, y un
  fallo de soldeer ya no se traga.
- `slither … 2>&1 | tee -a security-audit.log`, también con `pipefail`, para
  que el exit de Slither siga mandando.
- Los mensajes de error ahora indican los comandos pineados
  (`pipx install slither-analyzer==0.11.6`, `foundryup --install v1.10.1`).

Nota: `security-audit.log` es un artefacto runtime local del target (se crea
en la raíz del repo al correrlo); no debe commitearse.

## 6. Matriz de verificación local (misma toolchain que CI)

| Comando | Resultado |
|---|---|
| `forge fmt --check` | exit 0 |
| `forge build --sizes` | exit 0 (warnings preexistentes: EVM < london, AST source) |
| `forge test --no-match-path 'test/RecoveryReplay.t.sol' -vvv` | exit 0 — 10 tests passed (5 unit + 5 fuzz/invariants) |
| replay con `evidence/*.env` y `BSC_RPC_URL=https://bsc-dataseed.binance.org` | exit 0 — 1 test passed (`test_ReplayBscRecovery`) |
| `make security-audit` | exit 0 — `analyzed (2 contracts with 101 detectors), 0 result(s) found` (la exclusión de `solc-version` ya estaba justificada en el finding de auditoría previo) |
| `podman build -t safe-create2-forensics-validator:ci .` (imagen pineada) | exit 0 — dentro de la imagen: `forge Version: 1.10.1`, mismo commit SHA `7c15a1dd0c…` |
| validez YAML | `python3` + `yaml.safe_load` exit 0 (jobs: checks, replay, security-audit, ui, docker-build); `actionlint` no está instalado localmente |

## 7. Varianzas residuales (paridad NO exacta en estos puntos)

- **Build timestamp de Foundry:** el `forge --version` local marca
  `2026-11-26T19:16:30Z` y el de la imagen `v1.10.1`, `…T19:42:08Z`; el commit
  SHA y la versión son idénticos. Es paridad de veredicto, no identidad de
  binario bit a bit.
- **Instalador de foundryup:** el paso `curl -sL https://foundry.paradigm.xyz
  | bash` sigue trayendo la *herramienta* foundryup sin pin (local: `2.0.0`);
  lo pineado es la versión de Foundry instalada (`--install v1.10.1`).
- **Refs de actions:** `actions/checkout@v4`, `setup-python@v5`,
  `setup-node@v4` son tags mayores flotantes (estilo preexistente del repo),
  no SHAs pineados.
- **Runner:** `runs-on: ubuntu-latest` flota con la imagen del runner.
- **RPC del replay:** el job `replay` de CI usa
  `https://bsc-dataseed.bnbchain.org` mientras la corrida local de la matriz
  (y el default del `Makefile`) usa `https://bsc-dataseed.binance.org`. No
  estaba entre las referencias a corregir enumeradas; queda registrado para
  decisión del controller.
- **`security-audit.log`** runtime no ignorado en `.gitignore` (fuera de los
  archivos en alcance de este slice).

## 8. Hallazgos StS residuales fuera de alcance (no corregidos)

- `Makefile:53` (`podman-cache`): la creación del volumen descarta stdout al
  dispositivo nulo.
- `Makefile:71` (`podman-simulate-bsc-fork`): el trap de `kill` descarta
  stderr al dispositivo nulo y la sonda `cast block-number` descarta ambos
  streams al dispositivo nulo. (El `anvil` de esa línea sí combina stdout y
  stderr a un archivo `/tmp/anvil.log` dentro del contenedor.)
