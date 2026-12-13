# Evidence — slice ui-wizard (RecoveryPanel → wizard paso a paso, firma local)

- Repo: `/home/kvttvrsis/Documentos/GitHub/lapc506/safe-create2-forensics-validator`
- Rama: `feat/bsc-recovery-real-flow` (sin cambiar de rama)
- Baseline git: `9e86ec2 ci(tooling): pin Foundry, Slither, Python, Node and pnpm to local versions`
- Baseline limpia salvo `?? docs/2509.23824v2.pdf` (untracked preexistente, NO tocado).
- NO se commiteó ni se pusheó nada. Diff dejado para revisión del controller.

## Invariante y resultado

Given un visitante en su localhost, puede entender y ejecutar cada paso de la recuperación
desde el wizard SIN que su clave privada entre jamás al navegador.

Resultado: `RecoveryPanel.tsx` (antes simulación con Stepper de 4 pasos sin wallet) es ahora un
wizard de 5 pasos read-only + handoff de firma local:
1. Wallet solo lectura (BrowserProvider/window.ethereum, eth_accounts/eth_requestAccounts, chainId).
2. Verificación on-chain BSC (código, VERSION, getOwners, getThreshold, nonce, saldo USDC; baseline).
3. Preparación (destino validado con getAddress/checksum; comando make exacto).
4. Firma LOCAL en terminal del usuario (plantilla cast, divisor r/s/v de la firma pública, comando make exacto).
5. Verificación contra baseline (nonce +1, proxy en 0, destino acreditado) con relectura.

## Archivos tocados (solo claimed: app/src/** + app/README.md)

```
 M app/README.md
 M app/src/chain.ts
 M app/src/components/RecoveryPanel.tsx
?? docs/2509.23824v2.pdf        <- preexistente, no tocado
 app/README.md                        |  11 +-
 app/src/chain.ts                     |  95 +++++
 app/src/components/RecoveryPanel.tsx | 776 ++++++++++++++++++++++++++++++-----
```
Log: `logs-ui/15-git-status-after.log`, `logs-ui/15-git-diffstat.log`, `logs-ui/17-git-status-final.log`.
Fuera de scope intacto: `src/**`, `script/**`, `test/**`, `Makefile`, `.github/**`. Sin dependencias nuevas.

## Prechequeo de constantes (stop condition: case.ts vs .env)

`app/src/case.ts` coincide con `evidence/tx-e2fbeba669bbf2eccf097f562989f30418d341dd56ea9ed38e22cb0f0840a801.env`:
factory `0xa6B71E26…` (case.ts:10 / env:12), singleton `0xd9Db270c…` (case.ts:11 / env:13),
owner `0x6Cc524d1…` (case.ts:12 / env:14), proxy `0xf7D4B9e8…` (case.ts:13 / env:15),
saltNonce `2337204` (case.ts:15 / env:17; hex `0x23a9b4` case.ts:16 / env:18), initializer
(case.ts:17-18 / env:19), USDC `0x8AC76a51…580d`, balance raw/human (case.ts:21-23 / env:22-24).
Sin contradicción: no se paró por este motivo.

## Context7 (ethers v6, obligatorio antes de usar APIs)

- `resolve-library-id` → `/websites/ethers` y `/ethers-io/ethers.js`.
- Query `/ethers-io/ethers.js` sin resultados para BrowserProvider; reintento con `/websites/ethers`:
  - `new ethers.BrowserProvider(window.ethereum)` envuelve el proveedor EIP-1193 (migración v5→v6).
  - `provider.getNetwork()` devuelve la Network (chainId).
  - `getAddress(address)` devuelve dirección checksummed y valida el checksum en direcciones mixed-case (throw si falla).
Se usó exactly ese patrón: `ethers.BrowserProvider(eth)` + `provider.send('eth_accounts'|'eth_requestAccounts', [])`
+ `getNetwork()` + `ethers.getAddress` para cuenta y destino (RecoveryPanel.tsx:115-145 aprox., línea de `readWallet` en logs-ui/19).

## Interfaces reales citadas (archivo:línea) — leídas antes de escribir comandos en UI

### Preparación
- `Makefile:72-75` — `podman-prepare-recovery` exige `RECOVERY_DESTINATION`; carga `CASE`
  (`set -a; . './$(CASE)'; set +a`) y corre `forge script script/PrepareBscRecovery.s.sol --rpc-url '$(BSC_RPC_URL)' -vvv`.
  Default RPC `Makefile:10`: `https://bsc-dataseed.binance.org`. `CASE` default `Makefile:13`.
- `script/PrepareBscRecovery.s.sol:48-53` — `run() external view`; `RECOVERY_DESTINATION` con
  `vm.envOr(..., DEFAULT_SIM_DEST)`; exige destino != 0.
- `script/PrepareBscRecovery.s.sol:54-57` — lee `balanceOf(expectedProxy)` (exige > 0) y construye
  `transfer(destination, balance)`: **transfiere SIEMPRE el balance completo** (no hay montos parciales).
- `script/PrepareBscRecovery.s.sol:59-70` — safeTxHash con **nonce hardcodeado 0** (Safe recién desplegado).
- `script/PrepareBscRecovery.s.sol:79-82` — imprime el safeTxHash de 32 bytes a firmar.
- UI: muestra `make podman-prepare-recovery RECOVERY_DESTINATION=<checksummed>` exacto, avisa
  monto=tod o el balance (único modo), y **bloquea el avance si el nonce on-chain != 0**
  (`nonceBlocked`, RecoveryPanel.tsx:215,481).

### Firma (handoff local)
- Contrato/subordinate prescribe: `cast wallet sign --offline --no-hash <SAFE_TX_HASH> --private-key <clave en terminal>`.
- `Makefile:76-80` — existe `podman-sign-recovery`: exige `SAFE_TX_HASH` y `PRIVATE_KEY` en el host y corre
  `cast wallet sign --offline --no-hash "$(SAFE_TX_HASH)" --private-key "$(PRIVATE_KEY)"` (host, no podman).
- `script/PrepareBscRecovery.s.sol:31-33,82` — los comentarios citan la misma forma con `--offline`
  y un pipe `| cast parse-rpc-json`.

### ⚠️ Discrepancias verificadas con el toolchain fijado (reportadas en UI paso 4 y aquí)

Verificación ejecutada contra la imagen fijada del repo (`Makefile:7` `ghcr.io/foundry-rs/foundry:v1.10.1`),
con clave dummy evidente `0x000…0001` y hash dummy `0x000…0001` (logs-ui/02–05), porque en el host no hay `cast`
(logs-ui/01: `cast: orden no encontrada`):

1. `cast wallet sign --offline --no-hash …` → **error** en v1.10.1: `unexpected argument '--offline'`
   (log `logs-ui/03-cast-sign-dummy.log`). El `--help` de v1.10.1 (log `logs-ui/03-cast-wallet-sign-help.log`)
   documenta `--no-hash` y `-i/--interactive`, pero **no** `--offline`.
2. `cast parse-rpc-json` → `error: unrecognized subcommand 'parse-rpc-json'` en v1.10.1 (log `logs-ui/05-cast-parse-rpc-json.log`).
3. Forma verificada que sí firma en v1.10.1: `cast wallet sign --no-hash <hash> --private-key <dummy>`
   → salida `0x` + 130 hex, último byte `1c` = 28 (log `logs-ui/04-cast-sign-dummy-nooffline.log`).
   Es la firma ECDSA local habitual (r‖s‖v); firmar no necesita red.
   Split validado (logs-ui/14): para esa firma dummy, R=`0x6673…898`, S=`0x4c1a…9c89`, V=28.

Decisión UI (sin inventar comandos): el comando primario mostrado es la forma **verificada** con el
toolchain fijado, `cast wallet sign --no-hash <SAFE_TX_HASH> --private-key <TU_CLAVE_QUE_TECLEAS_SOLO_EN_TU_TERMINAL>`,
con alerta explícita de la discrepancia `--offline`/`parse-rpc-json` y nota de que en casts viejos que
acepten `--offline`, agregarlo no cambia la firma. Se ofrece además la alternativa
`cast wallet sign --no-hash <HASH> --interactive` (prompt local; documentada en el `--help` verificado),
que evita dejar la clave en el historial de comandos. El marcador de clave es solo texto de plantilla
para teclear en la terminal propia; no existe ningún input de clave en la página.
Follow-up fuera de scope: corregir `PrepareBscRecovery.s.sol:32-33,82` y `Makefile:80` a la forma v1.10.1.

### Ejecución
- `Makefile:81-85` — `podman-execute-recovery` exige `RECOVERY_DESTINATION`, `R`, `S`, `V`; corre
  `forge script script/ExecuteBscRecovery.s.sol --sig 'run(bytes32,bytes32,uint8)' $(R) $(S) $(V) --rpc-url '$(BSC_RPC_URL)' -vvv`.
- `script/ExecuteBscRecovery.s.sol:58-64` — `run(bytes32 r, bytes32 s, uint8 v)`; lee factory/singleton/proxy/saltNonce/initializer/`RECOVERY_DESTINATION` del env del caso.
- `script/ExecuteBscRecovery.s.sol:66-70` — si el código del proxy es 0, despliega con
  `createProxyWithNonce(singleton, initializer, saltNonce)` (permissionless) antes de ejecutar.
- `script/ExecuteBscRecovery.s.sol:72-94` — transfiere el balance completo, llama `execTransaction` con
  `abi.encodePacked(r,s,v)`, exige éxito y proxy en 0, loguea el nonce resultante.

### ⚠️ Discrepancia ejecución (reportada en UI paso 4 y aquí; NO corregida: Makefile fuera de scope)
- El encabezado `script/ExecuteBscRecovery.s.sol:49-53` documenta la ejecución real con
  `--broadcast --private-key …` (llave de difusión/gas).
- El target `Makefile:85` **no** pasa `--broadcast` ni llave de difusión: tal como está, simula, no transmite.
- La UI muestra el comando make exacto del Makefile:85 (con destino/r/s/v derivados de los campos cuando
  son válidos) **y** una alerta `warning` explícita: no dar el paso por ejecutado; la verdad es la
  relectura on-chain del paso 5. Follow-up fuera de scope: corregir el Makefile (agregar broadcast según
  el modelo de difusión decidido) y/o su documentación.

### Despliegue del proxy (si aún no existe)
- No hay target make de despliegue standalone en el repo (verificado por grep en Makefile/scripts).
- La UI muestra los parámetros exactos `factory.createProxyWithNonce(singleton, initializer, saltNonce)`
  con valores de `CASE` (initializer completo referenciado al `.env`, no truncado inventado), explica que es
  permissionless y que `ExecuteBscRecovery.s.sol:67-69` lo hace automáticamente al ejecutar.
  Preparar no requiere despliegue previo (`PrepareBscRecovery.s.sol:54` solo lee el balance del token).

## Decisiones de UX

- Stepper clickeable de 5 pasos (revisitar pasos) + Anterior/Siguiente; el paso de preparación bloquea el
  avance sin destino válido o con nonce != 0 (evita firmar un hash que el script calculó mal).
- Wallet: lectura silenciosa `eth_accounts` al montar (sin prompt), botón explícito solo si el usuario
  quiere `eth_requestAccounts`; listeners `accountsChanged`/`chainChanged` con cleanup. Estado “sin wallet”
  elegante e informativo, no bloqueante. Chip permanente “Solo lectura — tu clave no se usa aquí”,
  alerta si chainId != 56 con instrucción de cambio a BSC, y comparador read-only contra `OWNER_EOA`.
- Provider on-chain: wallet si está conectada en BSC 56; si no, `JsonRpcProvider` público
  `https://bsc-dataseed.binance.org` (RecoveryPanel.tsx:13,183). Errores de red: alerta con mensaje y
  botón Reintentar; la UI no se rompe. Lecturas del Safe con `allSettled` (`fetchSafeOnChainState`,
  chain.ts:71): si el proxy no existe se omiten VERSION/owners/threshold/nonce (no hay código que llamar);
  errores parciales se listan sin ocultar el resto.
- Campos del paso 4: `safeTxHash` (dato público) y firma devuelta por cast (65 bytes, ya pública al firmarse)
  como inputs **sin persistencia** (solo estado React en memoria de la sesión, nada en storage).
  La UI valida formato (hash 32 bytes; firma `0x`+130 hex con v ∈ {27,28}) y deriva R/S/V para armar
  el comando de ejecución. Textos de campo aclaran “NO tu clave privada”. Ningún input de tipo password.
- Cada comando en bloque copiable (botón Copiar, portapapeles del navegador; solo texto de comandos).
- Paso 5 compara contra baseline capturada en el paso 2/3 (nonce, saldo proxy, saldo destino):
  nonce+1, proxy USDC = 0, destino >= baseline_destino + monto. Botón de relectura del paso 5
  explícitamente NO toca la baseline.
- Explicaciones en español en cada paso: qué hace, por qué, qué puede salir mal.

## Verificación obligatoria (comandos + resultados; regla StS: toda salida capturada a logs, sin /dev/null)

Logs en `/tmp/opencode/bsc-recovery-orchestration/logs-ui/`:

| Log | Comando | Resultado |
|---|---|---|
| `00-baseline.log` | `git status --short --branch; git log --oneline -3; git diff --stat HEAD` | rama `feat/bsc-recovery-real-flow`, HEAD `9e86ec2`, solo `?? docs/2509.23824v2.pdf` |
| `10-pnpm-version.log` | `pnpm --version` | `12.16.1` |
| `11-pnpm-install.log` | `pnpm install --frozen-lockfile` (en `app/`) | exit 0, lockfile al día |
| `12-pnpm-build.log` | `pnpm build` (`tsc -b && vite build`) | **exit 0** (tras quitar un import `Grid` sin uso que tsc marcó TS6133 en el primer intento, también en el log) |
| `13-grep-security.log` | grep de seguridad (abajo) | ver sección siguiente |
| `01–05-cast-*.log` | verificación cast dummy en imagen v1.10.1 | ver discrepancias arriba |
| `14-sig-split-dummy.log` | split r/s/v de la firma dummy real de cast | R/S/V correctos, V=28 |
| `16-preview-smoke.log` | `pnpm preview` + curl a localhost:4173 | sirve `index.html` (smoke) |
| `15/17-git-status*.log` | `git status --short` después | solo 3 archivos claimed + pdf preexistente |

Nota: `pnpm build` genera `app/dist/` (ignorado por git; no aparece en status).

## Grep de seguridad (cada línea encontrada)

Comando del contrato: `grep -rnE 'privateKey|private_key|mnemonic|seed|localStorage' app/src`
→ log `logs-ui/13-grep-security.log`. Líneas:

```
app/src/components/RecoveryPanel.tsx:13:const BSC_PUBLIC_RPC = 'https://bsc-dataseed.binance.org';
app/src/components/RecoveryPanel.tsx:268:          memoria para firmar, ni en localStorage. La conexión de wallet es <b>solo lectura</b> (dirección y red).
```

Clasificación:
- `:13` — **falso positivo**: `seed` aparece dentro de la URL pública `bsc-dataseed…` (RPC). No es semilla ni clave.
- `:268` — **texto de advertencia** en la alerta de custodia (“nunca … ni en localStorage”). No hay uso de localStorage para claves (ni para nada: ningún `localStorage.` en código).

Grep extendido adicional `private-key|PRIVATE_KEY|type="password"` → log `logs-ui/13-grep-security-extended.log`. Única línea:

```
app/src/components/RecoveryPanel.tsx:232:  const castCommand = `cast wallet sign --no-hash ${safeTxHashNorm ?? '<SAFE_TX_HASH>'} --private-key <TU_CLAVE_QUE_TECLEAS_SOLO_EN_TU_TERMINAL>`;
```

Es la **plantilla de terminal** del paso 4: el marcador se reemplaza tecleando en la terminal propia;
no es un input, no captura ni envía la clave. No hay inputs `type="password"` en `app/src`.
No hay firma del owner dentro del navegador, ni claves en memoria/localStorage como mecanismo de firma.
(Los únicos datos pegados en la página son el safeTxHash y la firma ya producida por cast, ambos públicos,
y solo viven en estado React volátil de la pestaña.)

## Incertidumbre residual

- RPC público BSC desde el navegador: rate-limit/latencia del endpoint público
  `https://bsc-dataseed.binance.org` (y del proxy `/rpc` de dev en las otras pestañas) puede demorar o
  fallar lecturas; la UI muestra error + Reintentar y no bloquea el resto del flujo.
- La wallet inyectada varía por navegador/extensión: `eth_accounts` silencioso puede devolver vacío hasta
  autorizar; por eso el botón de conexión explícito y el estado “sin wallet” no bloqueante.
- La versión de `cast` en el localhost del usuario puede diferir de la fijada (v1.10.1): la UI documenta la
  forma verificada en la fijada y la discrepancia `--offline`; si su cast acepta `--offline`, agregarlo no cambia la firma.
- `cast wallet sign --interactive` se documenta desde el `--help` verificado de v1.10.1; no se pudo ejercitar
  interactivamente en este entorno sin TTY (la forma `--private-key` dummy sí se ejercitó).
- El paso 5 depende de que el usuario fije baseline antes de ejecutar (pasos 2/3) y revea destino válido;
  sin baseline, los criterios muestran “Sin datos / sin baseline” en vez de un falso OK.

## Follow-ups fuera de scope (no tocados por esta UI)

1. **Makefile:85 / Execute**: `podman-execute-recovery` no pasa `--broadcast` (simula). Corregir el target
   según el modelo de difusión (quién paga gas y con qué llave) o documentar la forma forge directa.
2. **Makefile:80 + PrepareBscRecovery.s.sol:32-33,82**: quitar `--offline` y el pipe inexistente
   `cast parse-rpc-json` para Foundry v1.10.1 fijado; preferir prompt interactivo o advertir historial.
3. **Prepare nonce 0 hardcodeado** (`PrepareBscRecovery.s.sol:69`): si el Safe ya ejecutó algo, el hash no
   sirve. La UI bloquea en ese caso; el fix (leer `nonce()` on-chain) es del script, fuera de scope.
4. **Monto parcial**: Prepare transfiere siempre el balance completo; soportar parciales requiere cambiar el script.
5. **Target de despliegue standalone** (opcional): hoy el deploy ocurre dentro de Execute; un target
   `podman-deploy-recovery` separado haría el paso 2 más directo.

## Estado final

- Diff solo en archivos claimed (`app/src/chain.ts`, `app/src/components/RecoveryPanel.tsx`, `app/README.md`).
- `pnpm install --frozen-lockfile` y `pnpm build` verdes.
- Sin commits ni push (lo hace el controller tras revisar).
