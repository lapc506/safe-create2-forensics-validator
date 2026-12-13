# Evidencia — ci-fixloop (ronda 2)

- **Repo/rama:** `safe-create2-forensics-validator` @ `feat/bsc-recovery-real-flow`, HEAD `9e86ec2`
- **Contrato:** `/tmp/opencode/bsc-recovery-orchestration/subordinate-ci-fixloop.md`
- **Regla:** sin commit, sin push. Verificador final = próximo run real de CI tras el push del controller.
- **Coexistencia:** el worker `ui-wizard` está editando `app/**` en este checkout
  (`app/README.md`, `app/src/chain.ts`, `app/src/components/RecoveryPanel.tsx`
  ya aparecían modificados en `fixloop-git-state.log` antes de mi primera
  edición). No toqué `app/**` ni nada fuera de scope; su trabajo sigue intacto
  en el working tree y no es mío.

## 1. Diagnóstico por run/job (ambos runs inspeccionados con `gh run view --log-failed`)

Logs propios de esta ronda: `fixloop-push-49053539707-log-failed.log`,
`fixloop-pr-49053542547-log-failed.log`; más los del controller
`ci-failed-full.log`, `prev-failed.log`, `run-history.log`, `pr-checks-rerun1.log`.

| Run | Job | Evidencia |
|---|---|---|
| 49053539707 push `9e86ec2` | `checks` (container) | `actions/checkout@v4` vía `docker exec` muere con `EACCES: permission denied, open '/__w/_temp/_runner_file_commands/save_state_<uuid>'` (errno -13) antes de fetchear. |
| 49053539707 push | `ui` (runner) | `git fetch --depth=1 origin +9e86ec2…:refs/remotes/origin/feat/bsc-recovery-real-flow` → `fatal: couldn't find remote ref 9e86ec2…`, exit 128, 3 reintentos. El log que devuelve `gh` tras el rerun (01:56Z) repite el mismo fallo: no fue propagación transitoria. |
| 49053542547 pull_request | `checks` (container) | Mismo `EACCES` en `save_state_…` dentro del contenedor. |
| 49053542547 pull_request | `ui` (runner) | `git fetch --depth=1 origin +22f49b5…:refs/remotes/pull/2/merge` → mismo `fatal: couldn't find remote ref 22f49b5…`, exit 128. **El error en PR es el mismo fetch-por-SHA que en push** (merge commit sintético en vez de tip de rama). |
| `4f2fbac` runs 49050710901 / 49050728645 (historial) | `checks` | Mismo `EACCES` con `:latest`, **antes** del pineo de la ronda 1: fallo sistémico preexistente del workflow, no causado por el pineo. `replay`/`security-audit`/`docker-build` quedaron `skipping` por `needs: checks` en todos los runs. |

Boundary: runner de GitHub vs local. En local la ronda 1 pasó toda la matriz
(forge, replay, slither, podman build); en CI ningún paso de forge/node llegó
a correr porque checkout murió antes en ambos jobs.

### Verificación contra el source de `actions/checkout@v4`

Descargado a `fixloop-checkout-*.ts` en `logs-ci/`:

- `input-helper.ts:79-95`: sin input `ref`, checkout usa `ref = context.ref` y
  `commit = context.sha`; un input de 40 hex también se clasifica como commit.
- `ref-helper.ts:87-96` (`getRefSpec`, con commit): para `refs/heads/…` devuelve
  ``+<commit>:refs/remotes/origin/<rama>`` y para `refs/pull/…`
  ``+<commit>:refs/remotes/pull/<n>/merge`` — exactamente los comandos fatales.
- `ref-helper.ts:107-117` (sin commit): ref de rama no-SHA ⇒
  `+refs/heads/<rama>*:refs/remotes/origin/<rama>*` (ref anunciada).
- `ref-helper.ts:69-74` (`getRefSpecForAllHistory`, el camino de
  `fetch-depth: 0`): siempre fetchea ramas/tags, **pero para eventos PR agrega
  igual** ``+<commit>:refs/remotes/pull/<n>/merge``.

## 2. Arreglo aplicado (solo `.github/workflows/test.yml`)

### H1 — des-containerizar `checks` y `replay`

Se quitó `container: image: ghcr.io/foundry-rs/foundry:v1.10.1` de ambos jobs.
Ahora instalan Foundry en el runner con el patrón que ya usaba
`security-audit`: `curl -sL https://foundry.paradigm.xyz | bash`,
`echo "$HOME/.foundry/bin" >> "$GITHUB_PATH"`, `foundryup --install v1.10.1`
(sintaxis probada con corrida real en la ronda 1). La paridad no se pierde:
sigue siendo Foundry `1.10.1` exacto. `Dockerfile` y `FOUNDRY_IMAGE` del
`Makefile` no cambian (runtime local podman).

### H2 — triggers + un único mecanismo de checkout

- Triggers: `push: branches: [main]` + `pull_request:` sin filtro. Un push a
  la rama del PR ya no dispara dos runs (push + pull_request).
- Mecanismo único en **los cinco** pasos de checkout:
  `ref: ${{ github.head_ref || github.ref_name }}` (rama head en
  pull_request, rama del push —ahora solo `main`— en push). Con ese input,
  según el source citado, checkout no deriva `commit` por SHA y fetchea por
  rama anunciada en ambos eventos.

### Alternativas rechazadas

- **`fetch-depth: 0` solo:** arregla el fetch de push a rama, pero para
  pull_request el source v4 igual incluye el refspec `+<SHA>:refs/remotes/pull/<n>/merge`
  (líneas 71-73 de `ref-helper.ts`), es decir el fetch por SHA que falló en el
  run 49053542547. Además trae todo el historial en cada job.
- **`ref` explícito al SHA del head:** un SHA de 40 hex se reclasifica como
  commit en `input-helper.ts:92-95` y vuelve al mismo refspec fallido.
- **`container.options` con `--user`:** mantendría el desacople de permisos
  runner/contenedor (workspace con archivos del usuario del contenedor) y un
  mapeo de uid frágil; des-containerizar es más simple y consistente con el
  job `security-audit` del mismo workflow.

### H3

El job `ui` no cambió salvo el `ref` de checkout exigido por H2. Nunca llegó a
correr su build en CI.

## 3. Validación local corrida

| Validación | Log | Resultado |
|---|---|---|
| `gh run view 49053539707 --log-failed` | `fixloop-push-49053539707-log-failed.log` | exit 0; confirma EACCES en `checks` y fetch-por-SHA en `ui` |
| `gh run view 49053542547 --log-failed` | `fixloop-pr-49053542547-log-failed.log` | exit 0; confirma EACCES en `checks` y fetch-por-SHA (merge) en `ui` |
| `yaml.safe_load` del workflow resultante | `fixloop-yaml-validity.log` | exit 0; triggers `{push: {branches: [main]}, pull_request: None}`, 5 jobs, `container: None` en todos, los 5 checkout con el `ref` explícito |
| grep `container:`/`image:`/`ghcr.io`/`latest` en `test.yml` | `fixloop-greps.log` | sin referencias a la imagen de container; `latest` solo en `runs-on: ubuntu-latest` (varianza ya registrada) |
| `forge fmt --check` (sanity local) | `fixloop-forge-fmt-check.log` | exit 0 |
| `git status`/`git diff` | `fixloop-git-state.log`, `fixloop-git-diff.log` | ver §4 |

No afirmo CI verde: la verificación final es el próximo run real tras el push
del controller y puede requerir una segunda iteración.

## 4. Archivos cambiados (diff --stat de este slice)

```
 .github/workflows/test.yml                         | 21 +++++--
 .../findings/2026-12-12/ci-toolchain-parity.md     | 65 ++++++++++++++++++++++
 2 files changed, 82 insertions(+), 4 deletions(-)
```

- `.github/workflows/test.yml`: triggers acotados; `checks`/`replay` sin
  `container:` con instalación de Foundry pineada en el runner; `ref`
  explícito en los 5 checkout.
- `docs/journal/findings/2026-12-12/ci-toolchain-parity.md`: **solo anexada**
  la sección §9 (causa raíz CI ronda 2, H1/H2, alternativas, verificación
  pendiente). Secciones previas intactas.

El `git status` muestra además los 3 archivos de `app/**` del worker
`ui-wizard` y el PDF untracked preexistente: ajenos, preservados, sin stagear.
`Makefile`, `Dockerfile`, `.gitignore`, `src/`, `test/`, `script/` sin tocar.

## 5. Incertidumbre residual explícita

- **CI real no ejecutado por mí** (prohibido pushear): que el `ref` por rama
  resuelva el fetch en el runner y que la instalación de Foundry en
  `checks`/`replay` corra verde solo lo prueba el próximo run del controller.
  Puede requerir una segunda iteración (p. ej. si el patrón
  `curl | bash` + `foundryup --install v1.10.1` en el runner tuviera algún
  problema propio, o si apareciera una causa raíz siguiente tras checkout).
- **Semántica del `ref` por rama:** en pull_request se testea el tip de la
  rama head al momento del fetch, no el merge commit sintético del evento;
  si la rama avanza mientras el job está en cola, el tip fetcheado puede ser
  más nuevo que el SHA del evento. Es el tradeoff del mecanismo elegido
  frente a fetchear por SHA (que el servidor rechazó en ambos eventos).
- `security-audit`, `replay` y `docker-build` nunca corrieron en CI (quedaban
  `skipping` por `needs: checks`); su primer run real será el del controller.
- Persisten las varianzas ya registradas en el finding §7 (tags mayores de
  actions, `ubuntu-latest`, instalador de foundryup sin pinear, host RPC del
  replay), fuera de los fixes H1/H2 de esta ronda.
