# Evidencia — security-audit python en runner (ronda 6)

- **Contrato:** `/tmp/opencode/bsc-recovery-orchestration/subordinate-ci-fixloop5.md`
- **Regla:** sin commit, sin push, sin tocar `app/**` (ui-wizard ronda 2 en curso;
  al entrar había mods suyas en `app/README.md` y `app/src/components/RecoveryPanel.tsx`,
  `fixloop5-git-before.log` — intactos, no son de esta ronda).
- **Run de origen:** `49054744821` sobre `3fc03e2` — checks/replay/docker-build/ui
  PASS; `security-audit` FAIL en `setup-python`: `The version '3.14.4' with
  architecture 'x64' was not found for Ubuntu 26.04.`
  (`logs-ci/run3fc03e2-secaudit.log` líneas 114, 119, 125-126; runner
  `ubuntu-26.04`, `freethreaded: false`).

## 1. Respuestas con evidencia del manifest actual

Descarga fresca: `fixloop5-python-versions-manifest.json` (curl exit 0 en
`fixloop5-manifest-download.log`); análisis en `fixloop5-manifest-314-analysis.log`
exit 0. El manifest lista por versión archivos tipo
`python-<ver>-linux-<NN.NN>-<arch>.tar.gz`.

**Q1 — ¿Qué versiones 3.14.x tienen builds para linux 26.04 x64?**

```
3.14.6, 3.14.7, 3.14.8, 3.14.9, 3.14.10, 3.14.11
```

Cada una con `python-<ver>-linux-26.04-x64.tar.gz` (el build sin freethreaded que
setup-python instala con `freethreaded: false`), más arm64/freethreaded. Ninguna
3.14.x anterior a 3.14.6 tiene build 26.04 (ni siquiera freethreaded/arm64).
Última 3.14.x estable en el manifest: 3.14.11.

**Q2 — ¿El build exacto 3.14.4 existe para alguna plataforma linux x64? ¿Cuáles?**

Solo `python-3.14.4-linux-22.04-x64.tar.gz` y
`python-3.14.4-linux-24.04-x64.tar.gz` (más arm64/freethreaded de 22.04 y
24.04). No existe 3.14.4 para 26.04 en ninguna arquitectura/variante.

Conclusión: 26.04 **sí** tiene builds de la línea 3.14 (aunque no la .4), así que
aplica la rama 1 del mecanismo del contrato. Tampoco se disparó ninguna
stop-condition (hay 3.14 en 26.04 y 3.14.4 en 24.04, como en la ronda 1).

## 2. Mecanismo aplicado (uno solo) y alternativa descartada

Aplicado: `python-version: '3.14.4'` → `'3.14'` **solo** en el job
`security-audit` (única línea del workflow). setup-python resuelve la última
3.14.x con build para la plataforma del runner (hoy 3.14.11 en 26.04 según el
orden del manifest) y la versión resuelta queda registrada en el log del propio
paso de setup-python (grupo "Installed versions", como se ve en el log del run
fallido) para que el controller la contraste con el 3.14.4 local. No se agregó
ningún paso nuevo: el alcance del contrato para este archivo es la línea de
`python-version` (y el `runs-on` solo si aplicaba la alternativa).

Descartada: `runs-on: ubuntu-24.04` solo en `security-audit` — habría conservado
el 3.14.4 exacto (Q2), pero la regla de la ronda ordena usar la línea 3.14 cuando
26.04 ofrece builds de la línea, y fijar 24.04 dejaba una imagen de runner mixta
en el workflow. Ningún otro pin cambió (slither 0.11.6, foundryup v1.10.1,
node/pnpm intactos).

## 3. Varianza de paridad resultante (precisa)

- Antes (round 1, contexto 22.04/24.04): paridad de **parche exacto** 3.14.4 = 3.14.4.
- Ahora (runner Ubuntu 26.04): paridad de **línea menor exacta 3.14.x** con
  **varianza de parche**: local 3.14.4; CI resuelve la última 3.14.x disponible
  para su plataforma (hoy 3.14.11), flotante dentro de la línea según el
  manifest al momento del run.
- **No se afirma "3.14.4 exacto" para CI.** La nota correctiva quedó anexada en
  el finding §14 sin reescribir la historia de §2.

## 4. Cambios y validación local

```
 .github/workflows/test.yml                         |  2 +-
 .../findings/2026-12-12/ci-toolchain-parity.md     | 40 ++++++++++++++++++++++
 2 files changed, 41 insertions(+), 1 deletion(-)
```

- `test.yml`: una sola línea (`python-version` en `security-audit`); el diff
  completo quedó acotado a ese job (`fixloop5-yaml-and-diff.log`).
- Finding: anexada la sección §14 (evidencia del manifest Q1/Q2, nota correctiva
  a §2 solo en contexto 26.04, mecanismo, alternativas, varianza).
- `yaml.safe_load` exit 0: `python-version: 3.14`, `runs-on: ubuntu-latest` y el
  resto de pasos de `security-audit` intactos (slither==0.11.6, foundryup v1.10.1).
- `git status` final (`fixloop5-git-final.log`): solo mis 2 archivos + PDF
  untracked preexistente. `app/**`, Makefile, scripts y otros jobs sin tocar.

## 5. Incertidumbre residual — lo que solo prueba el runner real

- Que setup-python resuelva una 3.14.x para Ubuntu 26.04 x64 en el próximo run
  (según el manifest debería ser 3.14.11 hoy) y el parche exacto que quede
  registrado en su log: lo observa el controller en el run real.
- Que con esa Python, `pipx install slither-analyzer==0.11.6` y
  `foundryup --install v1.10.1` (+ slither contra forge) corran verdes en el
  runner: el job `security-audit` nunca completó en CI todavía (antes moría por
  `needs: checks`, ahora por setup-python); su primer run completo será el del
  controller tras el push.
- `ubuntu-latest` sigue flotando: si volviera a resolver a 24.04, el `3.14`
  seguiría resolviendo la última 3.14.x de esa plataforma (varianza de parche
  igual, nunca exacta 3.14.4 salvo que se repine solo si el manifest la ofrece
  para la plataforma vigente).
