# Evidencia — ci-fixloop2 (ronda 3)

- **Contrato:** `/tmp/opencode/bsc-recovery-orchestration/subordinate-ci-fixloop2.md`
- **Regla:** sin commit, sin push, sin tocar `app/**`. Verificador final = próximo run real del controller.
- **Estado al entrar:** HEAD `0dcbc5e`, `git rev-parse --show-object-format` = `sha256`,
  git 2.53.0; `app/**` con modificaciones del worker ui-wizard intactas
  (`fixloop2-git-state-before.log`). Durante la ronda el controller commiteó ese
  trabajo ajeno como `beda501` (`feat(ui): add step-by-step BSC recovery wizard…`);
  mis dos archivos no se solapan con ese commit y mi diff final contra el HEAD
  actual sigue siendo solo mío (`fixloop2-git-state-after.log`).

## 1. Diagnóstico del run 49054014975

Log propio vía `gh run view 49054014975 --log-failed`
(`fixloop2-run49054014975-log-failed.log`), coincide con `fixloop-run-failed.log`
del controller:

- Run único de pull_request sobre `0dcbc5e`; fallaron `checks` (33 s) y `ui` (30 s)
  en `actions/checkout@v4`, ya **sin** EACCES de contenedor (H1 funcionó) y **sin**
  "couldn't find remote ref" por SHA (H2 funcionó: el log muestra
  `ref: feat/bsc-recovery-real-flow` y el fetch
  `+refs/heads/feat/bsc-recovery-real-flow*:refs/remotes/origin/feat/bsc-recovery-real-flow*`).
- Error nuevo en ambos jobs, tras el `git init /home/runner/work/…` pelado de
  checkout (línea 30 del log de `ui`): `fatal: mismatched algorithms: client
  sha1; server sha256`, exit 128, 3 reintentos por job.
- Causa: el repo es object-format **sha256** (verificado en local,
  `fixloop2-git-state-before.log`); el `git init` interno de checkout crea el
  repo vacío en sha1 por defecto y el fetch contra el servidor sha256 aborta.

## 2. Verificación de la hipótesis A en el source de checkout v4

Descargas en `logs-ci/`: `fixloop-checkout-*.ts` (ronda 2:
git-source-provider, ref-helper, input-helper, main, unsafe-pr-checkout) y
`fixloop2-checkout-git-command-manager.ts` (esta ronda).

| Verificación | Evidencia | Resultado |
|---|---|---|
| Nada menciona el formato en el source descargado | grep `sha256\|object-format\|objectFormat\|GIT_DEFAULT_HASH\|defaultObjectFormat` sobre los 5 archivos de la ronda 2 | sin coincidencias (`fixloop2-source-grep-downloaded.log`) |
| Cómo es el `init()` | `git-command-manager.ts:362-364`: `await this.execGit(['init', this.workingDirectory])`; grep de `--object-format`/sha1 explícito en ese archivo | es un `git init <dir>` pelado, sin `--object-format` (`fixloop2-git-command-manager-grep.log`) |
| ¿El env del proceso llega al hijo? | `git-command-manager.ts:617-623` (`execGit`): copia **todo** `process.env` al `env` del hijo y después superpone `gitEnv` | sí, hereda el env del paso |
| ¿`gitEnv` pisa `GIT_DEFAULT_HASH`? | `gitEnv` inicial = `GIT_TERMINAL_PROMPT`, `GCM_INTERACTIVE` (98-101); únicos sets posteriores: `GIT_LFS_SKIP_SMUDGE` (662) y `GIT_HTTP_USER_AGENT` (728) | no (`fixloop2-gitenv-grep.log`) |
| ¿`GIT_DEFAULT_HASH` fija el formato en `git init`? | `git init --help` local (git 2.53.0), líneas 177-181: el env (y `--object-format`) tiene precedencia sobre `init.defaultObjectFormat` (`fixloop2-git-init-help-full.log`) | sí, documentado |
| Prueba empírica local | en `/tmp/.../object-format-test/` (ya borrado): `git init` a secas → `rev-parse --show-object-format` = `sha1`; `GIT_DEFAULT_HASH=sha256 git init` → `sha256` | mecanismo A probado a nivel git (`fixloop2-git-init-env-test.log`) |

Conclusión: la hipótesis A es viable según source + docs + prueba empírica.
No aplica la stop-condition. La alternativa B (subir el tag mayor de checkout)
no se aplicó — ver §3.

## 3. Mecanismo aplicado (solo A)

`env: GIT_DEFAULT_HASH: sha256` en los **cinco** pasos de
`actions/checkout@v4` de `.github/workflows/test.yml` (`checks`, `replay`,
`security-audit`, `ui`, `docker-build`), junto al `ref:` de la ronda 2, que no
se tocó.

Decisión de alcance: `env` a nivel **step de checkout** y no a nivel workflow/job.
Así la variable vive solo en el proceso de checkout que ejecuta el `git init`;
los pasos `run:` (curl|bash de foundryup, `forge soldeer install`, slither,
node/pnpm, `docker build`) conservan su entorno sin la variable y nada de lo
que hagan internamente con git cambia de comportamiento. Es el alcance mínimo
que cubre los 5 jobs que usan checkout.

Alternativa B descartada por innecesaria en esta capa: subir
`actions/checkout` de tag mayor es una varianza nueva (y el source v4 no
contradice el env); queda como reserva documentada en el finding §10 si el run
real mostrara otro límite del v4 con repos sha256. No se aplicaron A y B.

## 4. Validación local corrida

| Validación | Log | Resultado |
|---|---|---|
| `gh run view 49054014975 --log-failed` | `fixloop2-run49054014975-log-failed.log` | exit 0; confirma mismatch sha1/sha256 en `checks` y `ui`, sin EACCES ni fetch-por-SHA |
| formato del repo + estado inicial | `fixloop2-git-state-before.log` | `sha256`, HEAD `0dcbc5e`, git 2.53.0 |
| greps en source checkout v4 (descargados + git-command-manager) | `fixloop2-source-grep-downloaded.log`, `fixloop2-git-command-manager-grep.log`, `fixloop2-execgit-env-grep.log`, `fixloop2-gitenv-grep.log` | sin `--object-format`; env heredado sin pisadas |
| `git init --help` (grep) | `fixloop2-git-init-help-grep.log` + full | precedencia del env documentada (líneas 177-181) |
| prueba empírica `git init` con/sin env | `fixloop2-git-init-env-test.log` | `sha1` default vs `sha256` con env |
| `yaml.safe_load` del workflow resultante | `fixloop2-yaml-validity.log` | exit 0; los 5 checkout con `env: {GIT_DEFAULT_HASH: sha256}` y su `ref:` intacto |
| relectura completa del workflow | `test.yml` líneas 1-100 | OK, sin cambios colaterales |
| `git diff` de mis archivos | `fixloop2-git-diff.log`, `fixloop2-git-state-after.log` | ver §5 |

## 5. Archivos cambiados (diff --stat)

```
 .github/workflows/test.yml                         | 10 +++++
 .../findings/2026-12-12/ci-toolchain-parity.md     | 48 ++++++++++++++++++++++
 2 files changed, 58 insertions(+)
```

- `test.yml`: +2 líneas de `env:` en cada uno de los 5 checkout. Nada más.
- `ci-toolchain-parity.md`: **solo anexada** la sección §10 (run 49054014975,
  error, formato verificado, respaldo en source/git help, mecanismo A,
  verificación pendiente). Secciones previas intactas.
- `app/**`, `Makefile`, `Dockerfile`, `.gitignore`, `src/`, `test/`, `script/`:
  sin tocar. El PDF untracked sigue igual.

## 6. Incertidumbre residual explícita

- **CI real no ejecutado por mí** (prohibido pushear): no afirmo que el run
  quede verde. Lo probado localmente es la cadena completa del mecanismo
  (env → proceso checkout → `execGit` hereda `process.env` → `git init` pelado
  crea el repo en el formato del env → fetch negocia contra servidor sha256),
  pero el verificador es el próximo run del controller y puede aparecer una
  capa siguiente (p. ej. otro límite de v4 con sha256 más allá del init, o
  fallos de jobs que nunca llegaron a correr: replay/security-audit/docker-build
  y el build de `ui`).
- El git del runner es 2.56.1 y el local 2.53.0: la semántica de
  `GIT_DEFAULT_HASH` está documentada desde mucho antes en ambos, pero el
  comportamiento exacto en el runner solo lo prueba ese run.
- Si el run real mostrara que v4 tiene otro tope con sha256, la reserva es la
  alternativa B (upgrade de tag mayor de checkout verificando changelog/source
  oficial), a aplicar sola en una ronda siguiente.
