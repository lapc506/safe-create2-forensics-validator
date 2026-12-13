# Evidence — follow-up ui-wizard ronda 2 (alinear textos paso 4 al flujo real)

- Repo: `/home/kvttvrsis/Documentos/GitHub/lapc506/safe-create2-forensics-validator`
- Rama: `feat/bsc-recovery-real-flow`; HEAD al iniciar: `3fc03e2`
  (wizard commiteado antes como `beda501`; flujo corregido en `a6624a4` + `3fc03e2`).
- Baseline limpia salvo `?? docs/2509.23824v2.pdf` (preexistente, no tocado).
- NO se commiteó ni se pusheó. Contrato ejecutado:
  `/tmp/opencode/bsc-recovery-orchestration/subordinate-ui-followup.md`.
- Alcance respetado: solo textos/plantillas en `app/src/components/RecoveryPanel.tsx` +
  `app/README.md` (repetía lo viejo). Sin cambios de lógica de wallet/lecturas/stepper,
  sin tocar Makefile/scripts/CI, sin dependencias nuevas, sin inputs de llaves.

## Interfaces reales verificadas antes de escribir (archivo:línea)

- `Makefile:76-81` — `podman-sign-recovery` exige `SAFE_TX_HASH` (64 hex sin 0x, línea 77) y
  `PRIVATE_KEY` del owner (línea 78); forma vigente línea 81:
  `cast wallet sign --no-hash "$(SAFE_TX_HASH)" --private-key "$(PRIVATE_KEY)"`;
  alternativa preferida sin historial comentada en línea 80:
  `cast wallet sign --no-hash --interactive "$(SAFE_TX_HASH)"`.
- `Makefile:82-87` — `podman-execute-recovery` exige destino (84), R/S/V (85) y
  `BROADCASTER_PRIVATE_KEY` (86, «any funded account that only pays gas; it need not be the owner»);
  línea 87 pasa `--broadcast --private-key '$(BROADCASTER_PRIVATE_KEY)'` a forge script.
- `script/ExecuteBscRecovery.s.sol:46-60` — WARNING transacción real; uso documentado con
  `--broadcast --private-key $BROADCASTER_PRIVATE_KEY` (53); la llave de difusión solo paga gas (54-55);
  el script abre su bloque `vm.startBroadcast()`/`stopBroadcast()` (57-60).
- `script/ExecuteBscRecovery.s.sol:77-103` — un solo bloque de broadcast cubre el deploy condicional
  del proxy (80-82) y el `execTransaction` (89-101); cierre en 103.
- `script/PrepareBscRecovery.s.sol:31-34,83-85` — ya usa la forma `--no-hash` vigente (sin `--offline`);
  la firma es 0x + 130 hex (r/s/v). Por eso la nota histórica de versión en UI quedó breve.

## Textos antes → después (resumen)

### Plantilla de ejecución (executeCommand, RecoveryPanel.tsx:235)
- Antes: `make podman-execute-recovery RECOVERY_DESTINATION=… R=… S=… V=…`
- Después: agrega al final
  `BROADCASTER_PRIVATE_KEY=<TU_LLAVE_DE_DIFUSION_QUE_TECLEAS_SOLO_EN_TU_TERMINAL>`
  como marcador de texto (jamás input). Cuando R/S/V se derivan de los campos pegados, el comando
  armado los lleva igual y la llave de difusión sigue como marcador.

### Firma (conservada + alineada en orden)
- Primaria conservada: `cast wallet sign --no-hash <SAFE_TX_HASH> --private-key <TU_CLAVE…>` (:232).
- Interactiva reordenada a la forma citada por Makefile:80 /
  `cast wallet sign --no-hash --interactive <SAFE_TX_HASH>` (:233).
- Nueva mención del target make: bloque
  `make podman-sign-recovery SAFE_TX_HASH=<64 hex sin 0x> PRIVATE_KEY=<TU_CLAVE_DEL_OWNER…>` (:234,553-558),
  con advertencia de teclear la clave solo en la terminal propia y preferencia por `--interactive`.
- La alerta larga de discrepancia `--offline` pasó a nota breve de versión (info): Makefile:81 y
  Prepare:83-85 ya usan la forma vigente verificada en v1.10.1; versiones históricas con `--offline`
  son rechazadas por v1.10.1 y agregarlo en otras versiones no cambia la firma.

### Custodia paso 4 (alerta principal, :515)
- Antes: «La clave no sale de tu máquina» (genérico, una sola llave implícita).
- Después: «hay dos, y ninguna se teclea aquí»: (a) llave del owner, solo en tu terminal para firmar
  con cast; (b) llave de difusión, solo en tu terminal/entorno para el target de ejecución, solo paga
  gas (requiere saldo BNB), puede ser otra cuenta fondeada y no necesita ser la owner. Ambas llaves
  aparecen en los comandos solo como marcadores de texto para reemplazar en la terminal propia.

### Alerta de ejecución (reemplazada por completo, :585-595)
- Antes (vieja, incorrecta hoy): «el target make actual no transmite… no pasa --broadcast ni llave de
  difusión: tal como está, simula… corregir el Makefile es un follow-up».
- Después: «Transacción real en BSC mainnet: verificá antes de ejecutar». Dice que el comando **sí
  transmite**: exige R/S/V + BROADCASTER_PRIVATE_KEY y pasa `--broadcast --private-key
  $BROADCASTER_PRIVATE_KEY` (Makefile:85-87); el script abre `vm.startBroadcast()` (:77-103) cubriendo
  deploy condicional + execTransaction en la misma corrida. Pide confirmar destino/monto/firma antes
  de correrlo y conserva: «la verdad final sigue siendo la relectura del paso 5».
- Eliminadas también las frases derivadas viejas: «ejecutar una simulación creyendo que es real»
  (riesgos del paso 4) y la referencia del paso 5 a la alerta vieja; ahora el paso 5 dice que si el
  nonce no cambió la corrida no dejó cambio on-chain y que la relectura es la verdad final (:653).
  La lógica/criterios del paso 5 no se tocaron.

### Deploy condicional (paso 2, :438)
- Precisado: el despliegue va **dentro del mismo bloque de broadcast** (`vm.startBroadcast()`,
  ExecuteBscRecovery.s.sol:77-82) que en la misma corrida cubre el execTransaction.

### README (app/README.md:57-64)
- Reemplazadas las dos afirmaciones viejas («Foundry rechaza --offline que citan scripts/Makefile» y
  «podman-execute-recovery no pasa --broadcast») por: distinción de las dos llaves como marcadores,
  ejecución que sí transmite (`--broadcast` + `vm.startBroadcast()`, deploy+exec en la misma corrida),
  y nota breve de versión `--no-hash` verificada / `--offline` histórico rechazado por v1.10.1.

## Verificación obligatoria (logs en logs-ui/, regla StS: salidas capturadas, sin /dev/null)

| Log | Comando | Resultado |
|---|---|---|
| `f2-00-baseline.log` | `git status --short --branch; git log --oneline -6` | rama correcta, HEAD `3fc03e2`, solo pdf untracked |
| `f2-11-pnpm-install.log` | `pnpm install --frozen-lockfile` (en `app/`) | exit 0 |
| `f2-12-pnpm-build.log` | `pnpm build` (tsc + vite) | **exit 0** |
| `f2-13-grep-security.log` | grep llaves (abajo) | solo marcadores/advertencias, clasificados |
| `f2-13-grep-password.log` | grep `type="password"` en app/src | exit 1 = sin coincidencias |
| `f2-14-grep-old-texts.log` | grep `simula` y `no pasa` en app/src + README | exit 1 = sin coincidencias en ambos |
| `f2-15-git-status.log` | `git status --short; git diff --stat` | solo archivos claimed |
| `f2-16-git-diff.patch` | `git diff` completo | 2 archivos, solo textos/plantillas |
| `f2-17-new-lines.log` | grep líneas nuevas clave | referencias de esta evidencia |

## Grep de seguridad sobre el diff (línea a línea, clasificado)

Comando: `grep -rnE 'privateKey|private_key|mnemonic|localStorage|PRIVATE_KEY|private-key' app/src`
(log `f2-13-grep-security.log`):

```
app/src/components/RecoveryPanel.tsx:232:  const castCommand = `cast wallet sign --no-hash ${safeTxHashNorm ?? '<SAFE_TX_HASH>'} --private-key <TU_CLAVE_QUE_TECLEAS_SOLO_EN_TU_TERMINAL>`;
app/src/components/RecoveryPanel.tsx:234:  const signMakeCommand = `make podman-sign-recovery SAFE_TX_HASH=${safeTxHashNorm ? safeTxHashNorm.slice(2) : '<SAFE_TX_HASH_64_HEX_SIN_0x>'} PRIVATE_KEY=<TU_CLAVE_DEL_OWNER_QUE_TECLEAS_SOLO_EN_TU_TERMINAL>`;
app/src/components/RecoveryPanel.tsx:235:  const executeCommand = `make podman-execute-recovery RECOVERY_DESTINATION=… R=… S=… V=… BROADCASTER_PRIVATE_KEY=<TU_LLAVE_DE_DIFUSION_QUE_TECLEAS_SOLO_EN_TU_TERMINAL>`;
app/src/components/RecoveryPanel.tsx:269:          memoria para firmar, ni en localStorage. La conexión de wallet es <b>solo lectura</b> (dirección y red).
app/src/components/RecoveryPanel.tsx:587:              podman-execute-recovery exige R, S, V y BROADCASTER_PRIVATE_KEY, y pasa{' '}
app/src/components/RecoveryPanel.tsx:588:              <code>--broadcast --private-key $BROADCASTER_PRIVATE_KEY</code> (Makefile, líneas 85-87);
```

Clasificación:
- `:232` — marcador de plantilla de la llave del owner para la terminal propia. Sin input, sin captura.
- `:234` — marcador de plantilla `PRIVATE_KEY` del owner en la alternativa make. Sin input.
- `:235` — marcador de plantilla `BROADCASTER_PRIVATE_KEY` (difusión). Sin input; es el cambio pedido.
- `:269` — texto de advertencia preexistente del paso 1. Sin uso de localStorage en código.
- `:587-588` — texto explicativo que cita nombres de variable del Makefile (sin valores).
- Sin coincidencias de `mnemonic`, `privateKey`/`private_key` como identificadores, ni inputs
  `type="password"` (grep dedicado, exit 1). La única entrada de usuario sigue siendo destination/
  safeTxHash/firma pública, sin persistencia.

## Grep de textos viejos

`grep -rn 'simula' app/src app/README.md` → sin coincidencias (exit 1).
`grep -rn 'no pasa' app/src app/README.md` → sin coincidencias (exit 1).
Log: `f2-14-grep-old-texts.log`. Ninguna afirmación de que el target simula/no transmite quedó en la UI.

## Git status final (solo claimed)

```
 M app/README.md
 M app/src/components/RecoveryPanel.tsx
?? docs/2509.23824v2.pdf
 app/README.md                        | 10 +++--
 app/src/components/RecoveryPanel.tsx | 71 +++++++++++++++++++++---------------
 2 files changed, 49 insertions(+), 32 deletions(-)
```
Log: `f2-15-git-status.log`. Sin commits ni push.

## Incertidumbre residual

- La forma `--interactive` se cita desde el Makefile:80 y el `--help` verificado en ronda 1
  (Foundry v1.10.1); no se ejercitó con TTY en este entorno — sigue siendo alternativa, no camino único.
- Que la ejecución transmita depende del entorno del usuario: cuenta de difusión fondeada en BNB,
  RPC BSC accesible desde podman y firma del owner vigente para ese destino/nonce. La UI ahora lo
  advierte y deja la relectura del paso 5 como verdad final.
- `PRIVATE_KEY=` / `BROADCASTER_PRIVATE_KEY=` tecleados en la shell pueden quedar en historial del
  shell del usuario; la UI lo mitiga para firma recomendando `--interactive`, pero para difusión el
  Makefile exige la variable en el comando (fuera de scope tocar el Makefile).
