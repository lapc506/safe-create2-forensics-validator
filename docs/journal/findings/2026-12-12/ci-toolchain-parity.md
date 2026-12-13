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

## 9. Causa raíz del CI real en rojo (ronda 2: runs de `9e86ec2`)

El slice de la ronda 1 se commiteó (`9e86ec2`) y el CI real de GitHub falló en
**ambos** runs del mismo push. Ningún comando del repo (forge, node) llegó a
ejecutarse: los dos fallos están en el boundary runner/`actions/checkout`, no
en el código ni en las versiones pineadas.

| Run | Job | Fallo (log) |
|---|---|---|
| `49053539707` (push) | `checks` (container) | `EACCES: permission denied, open '/__w/_temp/_runner_file_commands/save_state_…'` dentro de `actions/checkout@v4`, vía `docker exec` en el contenedor. |
| `49053539707` (push) | `ui` (runner pelado) | `git fetch --depth=1 origin +9e86ec2…:refs/remotes/origin/feat/bsc-recovery-real-flow` → `fatal: couldn't find remote ref 9e86ec2…`, exit 128 tras 3 reintentos; el rerun (01:56Z) repitió idéntico. |
| `49053542547` (pull_request) | `checks` (container) | Mismo `EACCES` en `save_state_…` que en el run push. |
| `49053542547` (pull_request) | `ui` (runner pelado) | `git fetch --depth=1 origin +22f49b5…:refs/remotes/pull/2/merge` → mismo `fatal: couldn't find remote ref`, exit 128 tras 3 reintentos. |

- **Preexistencia:** los runs de `4f2fbac` (`49050710901` push,
  `49050728645` pull_request, con `:latest` y antes del pineo) ya fallaban
  `checks` con el mismo `EACCES`. Es un fallo sistémico del workflow, no
  causado por el pineo de la ronda 1. En local todo estaba verde porque el
  boundary es otro: el usuario del contenedor Foundry no puede escribir en el
  directorio de file-commands del runner montado en `/__w/_temp`, y el fetch
  por SHA es un mecanismo de checkout contra el servidor de GitHub, no contra
  el repo local.
- **H1 (confirmada):** jobs `container:` + checkout ⇒ el proceso Node de
  checkout dentro del contenedor muere al escribir `save_state` antes de
  fetchear. **Arreglo:** `checks` y `replay` des-containerizados; instalan
  Foundry con el mismo patrón que ya usaba `security-audit`
  (`curl … | bash`, `$HOME/.foundry/bin` a `GITHUB_PATH`,
  `foundryup --install v1.10.1`), así que la paridad de versión sigue siendo
  `1.10.1` exacto. La imagen como tal ya no se usa en CI; `Dockerfile` y
  `FOUNDRY_IMAGE` del `Makefile` quedan intactos (runtime local podman).
  Alternativa rechazada: `container.options` con usuario/root — mantendría el
  desacople de permisos runner/contenedor (archivos root-owned en el
  workspace, mapeo de uid frágil) frente a un patrón de instalación ya usado
  en el mismo workflow sin contenedor.
- **H2 (confirmada en ambos eventos):** con el checkout por defecto
  (`fetch-depth: 1`, sin `ref`), checkout v4 deriva `commit = context.sha` y
  construye el refspec `+<SHA>:<destino>` (rama en push, merge commit de PR
  en pull_request): exactamente los comandos fatales de los logs. El servidor
  no resuelve ese SHA como ref en ningún evento, ni en rerun minutos después.
  **Arreglo (un solo mecanismo):** triggers `push: branches: [main]` +
  `pull_request:` sin filtro (un push a rama de PR ya no dispara dos runs) y
  `ref: ${{ github.head_ref || github.ref_name }}` en **los cinco** pasos de
  checkout. Con un `ref` de rama no-SHA, checkout v4 deja `commit` vacío y
  fetchea `refs/heads/<rama>*` (ref anunciada), evitando el refspec por SHA
  en push y en pull_request.
  Alternativas rechazadas:
  - `fetch-depth: 0`: en el source v4, `getRefSpecForAllHistory` igual agrega
    `+<commit>:refs/remotes/pull/<n>/merge` para eventos PR, o sea que el
    fetch de PR seguiría conteniendo el refspec por SHA que falló; solo
    arregla el caso push a rama.
  - `ref` explícito al SHA del head: un input de 40 hex se clasifica como
    commit y vuelve al mismo refspec `+<SHA>:…` que falló.
  Tradeoff aceptado del `ref` por rama: en pull_request se testea el tip de
  la rama head, no el merge commit sintético `refs/pull/<n>/merge`, y el tip
  es el del momento del fetch (no el SHA del evento si la rama avanzó en la
  cola). Alternativa `container.options` y las de arriba quedan como
  segunda iteración si el run real lo exige.
- **Job `ui`:** sin cambios salvo el `ref` de checkout (H3); su build nunca
  llegó a correr en CI porque murió en checkout.
- **Verificación:** local solo se probó `yaml.safe_load` (exit 0, sin
  referencias a `container:`/`image:` en CI y `latest` solo en
  `runs-on: ubuntu-latest`) y `forge fmt --check` (exit 0). **La verificación
  final es el próximo run real de CI tras el push del controller: queda
  pendiente y puede requerir una segunda iteración. No se afirma verde.**

## 10. Causa raíz sha256 del `git init` de checkout (ronda 3: run `49054014975`)

Sobre el commit de la ronda 2 (`0dcbc5e`), el run único de pull_request
falló en `checks` y `ui` con un error nuevo y más claro, tras desaparecer los
dos anteriores (ya no hay `EACCES` de contenedor ni `couldn't find remote
ref` por SHA; el log muestra `ref: feat/bsc-recovery-real-flow` y el fetch ya
va por `+refs/heads/feat/bsc-recovery-real-flow*:…`):

```
fatal: mismatched algorithms: client sha1; server sha256
```

- **Formato del repo (verificado):** este repositorio es object-format
  `sha256` (`git rev-parse --show-object-format` en el checkout local devuelve
  `sha256`). El `git init /home/runner/work/…` que corre `actions/checkout@v4`
  en el runner crea el repo vacío en sha1 por defecto, y el `fetch` posterior
  contra el servidor sha256 aborta con el mismatch (exit 128, 3 reintentos en
  ambos jobs; el boundary es, otra vez, el runner de GitHub, no el repo local).
- **Respaldo en el source de checkout v4** (descargado en la ronda 2 y
  completado en esta): `git-command-manager.ts` implementa el init como
  `execGit(['init', this.workingDirectory])` (líneas 362-364), sin ningún
  `--object-format` explícito, y ningún archivo del source menciona `sha256`,
  `object-format` ni `GIT_DEFAULT_HASH`. Además `execGit` copia **todo**
  `process.env` al entorno del hijo (líneas 617-620) y solo superpone
  `GIT_TERMINAL_PROMPT`, `GCM_INTERACTIVE`, `GIT_LFS_SKIP_SMUDGE` y
  `GIT_HTTP_USER_AGENT` vía `gitEnv` (líneas 98-101, 662, 728): nada pisa una
  variable de entorno de formato del repo.
- **Respaldo en git local:** `git init --help` (git 2.53.0) documenta que la
  variable de entorno `GIT_DEFAULT_HASH` (y `--object-format`) tiene
  precedencia sobre `init.defaultObjectFormat` al fijar el formato de un repo
  nuevo. Prueba empírica: `git init` a secas crea un repo `sha1`;
  `GIT_DEFAULT_HASH=sha256 git init` crea uno `sha256` (verificado con
  `rev-parse --show-object-format` en ambos).
- **Mecanismo aplicado (solo A, sin tocar el tag de la action):** `env:
  GIT_DEFAULT_HASH: sha256` en los **cinco** pasos de `actions/checkout`, es
  decir únicamente dentro del proceso de checkout que ejecuta el `git init`.
  Se prefirió el `env` del paso de checkout antes que a nivel de workflow o de
  job para no propagar la variable a los pasos `run:` (forge/soldeer, slither,
  node/pnpm, docker), que no la necesitan y así conservan su entorno intacto.
  Alternativa B (subir el tag mayor de checkout a una versión con soporte
  sha256 nativo) no se aplicó: con el env el source v4 ya es viable y subir el
  tag mayor agregaba una varianza nueva sin necesidad; queda como reserva si
  el run real mostrara otro límite del v4 con repos sha256.
- **Verificación:** `yaml.safe_load` exit 0 con el `env` presente en los 5
  checkout, más la prueba empírica de `git init` de arriba. **La verificación
  final sigue siendo el próximo run real de CI tras el push del controller:
  queda pendiente y puede requerir otra iteración. No se afirma verde.**

## 11. PATH de foundryup en el runner: depende de XDG (ronda 4, run `49054286192`)

El run sobre `b25fcb1` dio el job `ui` en PASS (checkout sha256, node/pnpm
pineados, build) — la ronda 3 funcionó — pero `checks` murió en 5 s en el paso
`foundryup --install v1.10.1` con `foundryup: command not found` (exit 127).

- **Causa:** el instalador oficial (`curl -sL https://foundry.paradigm.xyz`)
  decide el directorio con la base XDG: en su source, `BASE_DIR="${XDG_CONFIG_HOME:-$HOME}"`,
  `FOUNDRY_DIR="${FOUNDRY_DIR:-$BASE_DIR/.foundry}"` y
  `FOUNDRYUP_BIN_DIR="$FOUNDRY_DIR/bin"`. En el runner de GitHub
  `XDG_CONFIG_HOME` apunta a `~/.config`, así que el binario quedó en
  `/home/runner/.config/.foundry/bin` (el propio log del paso curl lo anuncia:
  *installing foundryup to /home/runner/.config/.foundry/bin* y sugiere ese
  `export PATH`), mientras el workflow registraba solo `$HOME/.foundry/bin`.
  En local (sin XDG) el destino sí es `~/.foundry/bin`, por eso acá nunca falló.
- **Arreglo:** en los tres jobs que instalan Foundry en el runner (`checks`,
  `replay`, `security-audit`), el paso de PATH ahora registra **ambos**
  directorios en `GITHUB_PATH` en un solo `run:` (`$HOME/.foundry/bin` y
  `$HOME/.config/.foundry/bin`); que uno no exista en un entorno dado es
  inocuo. Nada más del workflow cambió en esta parte. Verificación local:
  `yaml.safe_load` exit 0 con ambos directorios en los tres jobs. Que
  `foundryup` se encuentre en el runner real lo prueba el próximo run del
  controller; no se afirma verde.

## 12. Defectos de firma/execución destapados por el slice UI (ronda 4, parte B)

Verificados contra la imagen pineada `foundry:v1.10.1` con clave y hash dummy
(nunca llaves reales):

1. **`cast wallet sign --offline` no existe en v1.10.1.** La forma vieja del
   Makefile falla con `error: unexpected argument '--offline' found` (exit 2).
   La forma vigente, `cast wallet sign --no-hash <hash> --private-key <key>`,
   firmó el dummy y produjo `0x` + 130 hex (132 caracteres; `v` = último byte,
   `0x1c` = 28 en la prueba). El `--help` de `cast wallet sign` en la imagen
   documenta `--no-hash`, `--private-key` y `-i/--interactive` (prompt de la
   llave, sin historial de shell); no lista ningún flag offline.
2. **`cast parse-rpc-json` no existe como subcomando** en el `cast` de la
   imagen (no aparece en su listado de comandos). Los comentarios que lo
   citaban prescribían un pipe imposible.
3. **`podman-execute-recovery` no pasaba `--broadcast`** (solo simulaba), pese
   a que el encabezado de `ExecuteBscRecovery.s.sol` documenta la forma real
   con `--broadcast --private-key`. Verificado en `forge script --help` de la
   imagen v1.10.1: ambos flags existen.

Correcciones aplicadas (solo comentarios en los scripts, sin tocar lógica):

- `Makefile` `podman-sign-recovery`: se quitó el flag inexistente; queda
  `cast wallet sign --no-hash "$(SAFE_TX_HASH)" --private-key "$(PRIVATE_KEY)"`
  con un comentario que señala la alternativa preferida `--interactive` para
  no dejar la llave en el historial de shell.
- `Makefile` `podman-execute-recovery`: exige además `BROADCASTER_PRIVATE_KEY`
  (guard con mensaje claro, sin imprimir la llave) y pasa
  `--broadcast --private-key '$(BROADCASTER_PRIVATE_KEY)'` espejando el
  encabezado del script. Esa llave solo paga gas: puede ser cualquier cuenta
  fondeada, no necesita ser la owner.
- `PrepareBscRecovery.s.sol`: los comentarios (y el string de guía que imprime
  `run()`, solo texto) ya no citan el flag ni el pipe inexistentes; ahora
  describen la división verificada de la firma: `0x` + 130 hex, `r` = primeros
  64 hex tras el `0x`, `s` = siguientes 64, `v` = último byte (27/28).
- `ExecuteBscRecovery.s.sol`: el encabezado ahora nombra
  `$BROADCASTER_PRIVATE_KEY` como la llave de difusión/gas del Makefile.

Verificación local con dummies (llave `0x…01`, hash `0xaa…aa`, firma
`r=1…/s=1…/v=27`, destino `0x…dEaD`): `forge fmt --check` y
`forge build --sizes` en verde (un primer `fmt --check` partió la línea larga
del string de guía; se aplicó el wrap que pide el formateador); el guard sin
`BROADCASTER_PRIVATE_KEY` frena el target con su mensaje antes de entrar a
podman; y el comando completo con `--broadcast` contra BSC RPC falló **en
simulación** con `Error: script failed: GS026` (firma dummy rechazada por el
Safe), sin `unexpected argument` y sin broadcast real (no se creó directorio
`broadcast/`; la llave dummy no tiene fondos). Grep residual en
`Makefile`/`script/`: sin el flag inexistente ni el pipe inexistente.
**Un broadcast real con fondos y una firma válida no se ejecutó ni se probó:**
queda para la corrida real del controller/operador con la llave de difusión
correspondiente.

## 13. El flag `--broadcast` de la CLI no bastaba: bloque `startBroadcast` en el script (ronda 5)

Confirmado leyendo el script: `run()` nunca llamaba `vm.startBroadcast()`.
En Foundry, `forge script --broadcast` solo transmite las transacciones
enviadas dentro de un bloque `startBroadcast`/`stopBroadcast`; sin ese bloque
todo corre en simulación y nada sale a la red. La ronda 4 dejó el comando
correcto en el Makefile, pero el flujo real habría quedado mudo: el operador
firmaría, ejecutaría el target "con éxito" y los fondos no se moverían.

- **Firma verificada en el forge-std fijado** (`dependencies/forge-std-1.17.0`):
  `src/Vm.sol:1505` declara `function startBroadcast() external;` (sin
  argumentos; la cuenta la aporta la CLI) y `src/Vm.sol:1516`,
  `function stopBroadcast() external;`.
- **Cambio (solo `ExecuteBscRecovery.s.sol`, sin tocar firma/destino/montos ni
  la interfaz `run(r,s,v)`):** un único bloque `vm.startBroadcast()` /
  `vm.stopBroadcast()` sin argumentos cubre el deploy condicional
  `createProxyWithNonce` y la llamada `execTransaction` (las lecturas
  intermedias `code.length`/`balanceOf` y los cómputos puros quedan dentro: es
  la forma más clara, un solo par de fronteras auditable). Todos los `require`
  de sanidad y el log final de nonce quedaron **fuera**, después del
  `stopBroadcast()`. El script no lee ninguna llave ni variable de llave; la
  cuenta de difusión sigue llegando por `--private-key` de la CLI (Makefile),
  y el encabezado ahora lo dice explícitamente.
- **Evidencia dry (solo dummies, sin fondos; `r=s=0x…01`, `v=27`, destino
  `0x…dEaD`, RPC BSC):** `forge fmt --check`, `forge build --sizes` y
  `forge test` sin replay en verde (10 tests). En modo simulación (sin
  `--broadcast`) el trace muestra `VM::startBroadcast()`, el deploy simulado,
  el `balanceOf` con los fondos atrapados y la llegada a `execTransaction`,
  donde aborta con `GS026` — la lógica de negocio no cambió. Con
  `--broadcast --private-key <dummy>` vía el target del Makefile, el mismo
  recorrido aborta en la fase de simulación **antes de transmitir**: sin
  `unexpected argument`, sin señales de envío en el log y sin directorio
  `broadcast/` creado. **La transmisión real no se ejecutó** (exige firma
  válida de la owner y cuenta fondeada del operador, fuera de esta ronda):
  queda como verificación del operador, junto con releer el nonce/balance en
  la UI paso 5.

## 14. Python 3.14.4 no existe para Ubuntu 26.04: paridad por línea 3.14 (ronda 6)

El run real `49054744821` (sobre `3fc03e2`) dio `checks`, `replay`,
`docker-build` y `ui` en PASS, pero `security-audit` murió en 5 s en
`actions/setup-python@v5`: `The version '3.14.4' with architecture 'x64' was
not found for Ubuntu 26.04.` El runner `ubuntu-latest` hoy resuelve a Ubuntu
26.04 (imagen `ubuntu-26.04`).

- **Evidencia del manifest actual** de `actions/python-versions`
  (descargado en esta ronda):
  - **Q1 — builds 3.14.x para linux 26.04 x64:** existen para **3.14.6,
    3.14.7, 3.14.8, 3.14.9, 3.14.10 y 3.14.11** (incluido el `…-x64.tar.gz` sin
    freethreaded que usa setup-python con `freethreaded: false`). Ninguna
    versión 3.14.x anterior a 3.14.6 tiene build 26.04.
  - **Q2 — build exacto 3.14.4:** solo `linux-22.04-x64` y `linux-24.04-x64`
    (más sus variantes arm64/freethreaded). No hay 3.14.4 para 26.04.
- **Nota correctiva sobre §2 (sin reescribirla):** la afirmación de la ronda 1
  («3.14.4 exacto existe en el manifest, sin varianza residual de parche») era
  correcta para 22.04/24.04, que era lo que el manifest ofrecía entonces para
  linux x64; en el contexto del runner actual (Ubuntu 26.04) **ya no es
  cierta**: el parche exacto 3.14.4 no se puede resolver ahí.
- **Mecanismo aplicado (uno solo):** `python-version: '3.14'` **solo** en el
  job `security-audit`. Como 26.04 sí tiene builds de la línea, setup-python
  resuelve la última 3.14.x disponible para esa plataforma (hoy 3.14.11 según
  el orden del manifest; la resuelta queda registrada en el log del propio
  paso de setup-python para contrastarla con el 3.14.4 local).
  Alternativa descartada: fijar `runs-on: ubuntu-24.04` solo en ese job
  habría conservado el 3.14.4 exacto, pero a costa de una imagen de runner
  mixta en el workflow; la regla de esta ronda era usar la línea 3.14 cuando
  26.04 ofrece builds de la línea.
- **Varianza de paridad resultante, declarada con precisión:** la paridad de
  Python CI/local pasa de **parche exacto (3.14.4 = 3.14.4)** a **línea menor
  exacta (3.14.x en ambos lados) con varianza de parche**: local es 3.14.4 y
  CI resuelve la última 3.14.x con build para su runner (hoy 3.14.11 en
  26.04), flotante dentro de la línea según el manifest. **No se afirma
  "3.14.4 exacto" para CI.** El resto de pines no cambió (slither 0.11.6,
  foundryup v1.10.1, node/pnpm). Verificación local: `yaml.safe_load` exit 0 y
  diff acotado a esa única línea del job. Que setup-python resuelva en el
  runner y que pipx instale slither==0.11.6 solo lo prueba el próximo run real.
