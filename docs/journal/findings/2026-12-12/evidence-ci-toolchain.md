# Evidencia — slice ci-toolchain (subordinate)

- **Repo:** `/home/kvttvrsis/Documentos/GitHub/lapc506/safe-create2-forensics-validator`
- **Rama:** `feat/bsc-recovery-real-flow` (sin cambio de rama, sin commit, sin push)
- **Contrato:** `/tmp/opencode/bsc-recovery-orchestration/subordinate-ci-toolchain.md`
- **Logs:** `/tmp/opencode/bsc-recovery-orchestration/logs-ci/`
- **Invariante:** Given los mismos lockfiles y versiones pineadas en local y en CI, Then
  `forge fmt --check`, `forge build`, los tests unit/fuzz, el replay BSC y el audit
  Slither producen el mismo veredicto pass/fail en ambos lados.
- **Standards leídos antes de editar:** DPC (`dependency-caching.md`), CIS
  (`ci-security-standards.md`), StS (`stderr-stream-standards.md`).
- **StS en shell:** todo comando con captura fue a `> <log> 2>&1` en `logs-ci/` o a
  captura en variable. Ningún stream descartado en mis comandos. El primer intento
  de escribir el finding fue bloqueado por el guard por citar en prosa un patrón
  prohibido; se reescribió sin el literal (dispositivo nulo descripto en palabras).

## 1. Git status antes / después

Antes (`logs-ci/git-status-before.log`, también `git-diff-before.log`), rama
`feat/bsc-recovery-real-flow`, trabajo previo sin commitear preservado:

```
 M .github/workflows/test.yml
 M Makefile
 M remappings.txt
 M script/ExecuteBscRecovery.s.sol
 M script/PrepareBscRecovery.s.sol
?? docs/2509.23824v2.pdf
?? docs/journal/findings/2026-12-12/security-audit-slither-solc076.md
?? slither.config.json
?? test/RecoveryReplay.t.sol
?? test/SafeCreate2ValidatorInvariants.t.sol
diff --stat antes: 5 files changed, 71 insertions(+), 25 deletions(-)
```

Después (`logs-ci/git-status-after.log`), mismo trabajo previo intacto +
delta de este slice (`Dockerfile` modificado, finding nuevo):

```
 M .github/workflows/test.yml
 M Dockerfile
 M Makefile
 M remappings.txt
 M script/ExecuteBscRecovery.s.sol
 M script/PrepareBscRecovery.s.sol
?? docs/2509.23824v2.pdf
?? docs/journal/findings/2026-12-12/ci-toolchain-parity.md
?? docs/journal/findings/2026-12-12/security-audit-slither-solc076.md
?? slither.config.json
?? test/RecoveryReplay.t.sol
?? test/SafeCreate2ValidatorInvariants.t.sol
diff --stat después: 6 files changed, 90 insertions(+), 28 deletions(-)
  test.yml 53, Dockerfile 2, Makefile 21, remappings.txt 2 (previo), scripts (previos)
```

`docs/2509.23824v2.pdf` no tocado ni stageado. El `security-audit.log` runtime
que genera el target corregido durante la matriz se borró al terminar
(`logs-ci/cleanup-security-audit-log.log`); no queda en el status.

## 2. Tabla de versiones local vs CI

| Herramienta | Local exacto (verificado) | CI antes | CI después |
|---|---|---|---|
| forge | 1.10.1, commit `7c15a1dd0ca75f2b4d6d7961ac55aacbe5cf6378` | imagen `:latest` en checks/replay | imagen `ghcr.io/foundry-rs/foundry:v1.10.1` |
| cast | 1.10.1, mismo commit | (vía imagen) `:latest` | (vía imagen) `v1.10.1` |
| anvil | 1.10.1, mismo commit | (vía imagen) `:latest` | (vía imagen) `v1.10.1` |
| foundry (security-audit job) | 1.10.1 en `~/.foundry/bin` | `foundryup` sin pin | `foundryup --install v1.10.1` |
| slither | 0.11.6 (pipx) | `pipx install slither-analyzer` sin versión | `slither-analyzer==0.11.6` |
| python3 | 3.14.4 | 3.12 | 3.14.4 exacto |
| node | v26.8.2 | sin job | setup-node `26.8.2` |
| pnpm | 12.16.1 | sin job | `pnpm@12.16.1` global + `--frozen-lockfile` |

Fuente: `logs-ci/versions-local.log` (su exit 1 final es solo la sonda de
`actionlint`, ausente; todas las versiones se leyeron antes de ese punto).

## 3. Comandos y resultados (exit + resumen)

### Verificaciones previas a pinear

| Comando | Log | Resultado |
|---|---|---|
| `podman manifest inspect ghcr.io/foundry-rs/foundry:v1.10.1` | `podman-manifest-v1.10.1.log` | exit 0, índice OCI multi-arch (amd64/arm64); el tag existe |
| `foundryup --help` + `foundryup --version` | `foundryup-help.log` | exit 0; `-i/--install <VERSION>` instala una versión; `-V/--version` imprime la versión de la herramienta foundryup (2.0.0), no el pin |
| `foundryup --install v1.10.1` (corrida real) y `forge --version` | `foundryup-install-v1.10.1.log` | exit 0; Sigstore verificado; `forge 1.10.1`, commit `7c15a1dd0c…` |
| manifest `actions/python-versions` (parse 3.14.x) | `python-314-versions.log`, `python-3144-linux.log` | exit 0; existe `3.14.4` con builds linux x64 → pin exacto posible, sin varianza de parche |
| índice nodejs.org (v26.x) | `node-2682-check.log` | exit 0; `v26.8.2` existe |
| registry npm `pnpm/12.16.1` | `pnpm-12161-parse.log` | exit 0; versión 12.16.1 existe |
| `pnpm install --frozen-lockfile` en `app/` | `ui-pnpm-install-frozen.log` | exit 0 |
| `pnpm run build` en `app/` | `ui-pnpm-build.log` | exit 0 (`tsc -b && vite build`, 1074 módulos) |

### Matriz de verificación

| Comando | Log | Resultado |
|---|---|---|
| `forge fmt --check` | `forge-fmt-check.log` | exit 0 |
| `forge build --sizes` | `forge-build-sizes.log` | exit 0; SafeCreate2Validator runtime 1,929 B (warnings preexistentes EVM<london y AST source) |
| `forge test --no-match-path 'test/RecoveryReplay.t.sol' -vvv` | `forge-test-unit.log` | exit 0; 10 passed, 0 failed (5 unit + 5 fuzz/invariants) |
| replay: `. evidence/*.env` + `BSC_RPC_URL=https://bsc-dataseed.binance.org forge test --match-path 'test/RecoveryReplay.t.sol' -vvv` | `forge-test-replay-bsc.log` | exit 0; 1 passed (`test_ReplayBscRecovery`) |
| `make security-audit` (PATH con `~/.foundry/bin`) | `make-security-audit.log` | exit 0; `analyzed (2 contracts with 101 detectors), 0 result(s) found` — coincide con lo esperado tras excluir `solc-version` (justificado en el finding previo) |
| `podman build -t safe-create2-forensics-validator:ci .` | `podman-build-pinned.log` | exit 0; pull y build con `FROM …:v1.10.1`; adentro `forge Version: 1.10.1`, mismo commit SHA (timestamp de build distinto: 19:42:08Z vs 19:16:30Z local) |
| validez YAML: `python3 -c yaml.safe_load(…)` | `yaml-validity.log` | exit 0; jobs `checks, docker-build, replay, security-audit, ui`. `actionlint` no existe localmente (ver `versions-local.log`); se usó `yaml.safe_load` |
| greps residuales `latest` / dispositivo nulo en Makefile | `residual-greps.log` | `latest` solo queda en `runs-on: ubuntu-latest`; descartes al dispositivo nulo solo en líneas 53 y 71 (fuera de alcance) |

Ninguna stop-condition se disparó: el tag existe, el pin de foundryup quedó
demostrado con corrida real, y ningún test/audit falló.

## 4. Archivos cambiados

Delta de este slice (el diff vs HEAD incluye además trabajo previo sin
commitear en `test.yml`/`Makefile`, visible en `git-diff-before.log`):

- `.github/workflows/test.yml` — imagen `v1.10.1` ×2 (checks, replay);
  `python-version: '3.14.4'`; `slither-analyzer==0.11.6`;
  `foundryup --install v1.10.1`; nuevo job `ui` pineado.
- `Makefile` — `FOUNDRY_IMAGE` default a `:v1.10.1`; target `security-audit`
  reescrito StS (captura en variable para las sondas `command -v`;
  `set -o pipefail; … 2>&1 | tee security-audit.log` para soldeer y slither;
  se quitó el `|| true` que enmascaraba el fallo de `forge soldeer install`;
  mensajes de error con los comandos pineados).
- `Dockerfile` — `FROM ghcr.io/foundry-rs/foundry:v1.10.1`.
- `docs/journal/findings/2026-12-12/ci-toolchain-parity.md` — NUEVO (finding en
  español: tabla local vs CI, comandos, resultados, varianzas residuales).
- `slither.config.json` — sin cambios (justificación abajo).

Diff completo del slice: `logs-ci/git-diff-after-claimed.log`.

## 5. Decisiones

1. **foundryup:** se usa `--install v1.10.1` (probado en corrida real), no
   `--version` (eso imprime la versión de la herramienta, 2.0.0).
2. **Python:** `3.14.4` exacto, porque el manifest de setup-python lo ofrece
   para linux x64. No afirmar paridad exacta si no: acá sí es exacta a nivel
   versión de CPython (ver incertidumbre sobre el runner real).
3. **Node/pnpm → opción (a), job `ui` pineado:** node `26.8.2` exacto vía
   setup-node@v4, pnpm `12.16.1` exacto vía `npm install --global pnpm@12.16.1`
   (sin action extra), `pnpm install --frozen-lockfile` y `pnpm run build`,
   todos en `app/`. Justificación: ambas versiones exactas existen upstream y
   la precondición local (frozen + build) pasó con exit 0. `app/package.json`
   no tiene `packageManager`, por eso el pin va explícito en el workflow. Sin
   caché de store pnpm: no afecta el veredicto, solo tiempos.
4. **`slither.config.json` sin tocar:** local y CI ya consumen el mismo archivo
   vía `--config`; la paridad la da el binario pineado (Slither 0.11.6 +
   Forge 1.10.1), no el contenido.
5. **Target `security-audit` StS sin enmascarar fallos:** además del sink de
   log, se quitó el `|| true` del `forge soldeer install` y se agregó
   `pipefail`, porque preservar el stream pero tragar el exit seguiría
   convirtiendo un fallo en falso pass.
6. **RPC del replay no cambiado:** CI usa `bsc-dataseed.bnbchain.org` y la
   matriz local (y el default del Makefile) `bsc-dataseed.binance.org`. No
   estaba entre las referencias enumeradas a corregir; queda como varianza
   residual para decisión del controller (ver finding §7).

## 6. Incertidumbre residual

- **CI real no ejecutado** (prohibido pushear en este slice): la resolución de
  `3.14.4` (setup-python) y `26.8.2` (setup-node) está probada contra los
  manifiestos upstream, no contra un runner de GitHub real. El build local
  con podman y la identidad de commit SHA de Forge sí están probados.
- **Foundry:** misma versión y commit SHA local/CI-imagen, distinto build
  timestamp (19:16:30Z vs 19:42:08Z). Paridad de veredicto, no de binario.
- **foundryup herramienta sin pinear:** `curl -sL https://foundry.paradigm.xyz
  | bash` sigue trayendo la última herramienta (local 2.0.0); solo la versión
  de Foundry instalada quedó pineada.
- **Refs flotantes ajenas al toolchain enumerado:** `actions/checkout@v4`,
  `setup-python@v5`, `setup-node@v4` (tags mayores) y `runs-on: ubuntu-latest`.
- **`security-audit.log`** que crea el target en la raíz del repo no está en
  `.gitignore` (fuera de alcance; el controller decide si lo ignora).

## 7. Hallazgos StS fuera de alcance (NO corregidos, registrados)

- `Makefile:53` — target `podman-cache`: la creación del volumen descarta
  stdout al dispositivo nulo.
- `Makefile:71` — target `podman-simulate-bsc-fork`: el trap de `kill` descarta
  stderr al dispositivo nulo y la sonda `cast block-number` descarta ambos
  streams. (El `anvil` de esa misma línea sí combina a `/tmp/anvil.log` dentro
  del contenedor.)

Detalle completo en el finding nuevo
`docs/journal/findings/2026-12-12/ci-toolchain-parity.md`.
