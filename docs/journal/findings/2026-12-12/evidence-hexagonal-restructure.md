# Evidencia: reestructura hexagonal / Clean Architecture (2026-12-12)

- **Repo / rama:** `safe-create2-forensics-validator`, rama
  `feat/bsc-recovery-real-flow`, HEAD de partida `537fccb`. Sin commit ni push
  (revisa y commitea el controller).
- **Estado al entrar:** limpio salvo `docs/2509.23824v2.pdf` untracked
  intencional (intocado en esta reestructura).
- **Invariante (BDD):** Given la nueva jerarquía, Then el dominio en `core/`
  no importa nada de `ports/` ni de `adapters/`, todo lo que importa infra
  vive en adaptadores, y la matriz completa (fmt/build/test/replay/audit/UI
  build) sigue verde. **Resultado: PASS** (ver §5; dos desvíos de scope
  justificados en §4).

## 1. Árbol antes / después

Antes (HEAD, solo rutas relevantes versionadas):

```text
src/SafeCreate2Validator.sol
script/{ValidateSafeProxy,PrepareBscRecovery,ExecuteBscRecovery,SimulateBscRecovery,VerifyOwnerSignature}.s.sol
test/{SafeCreate2Validator,SafeCreate2ValidatorInvariants,RecoveryReplay}.t.sol
foundry.toml  remappings.txt  soldeer.lock
app/src/{case.ts,chain.ts,create2.ts,App.tsx,main.tsx,vite-env.d.ts}
app/src/components/{CasePanel,OnChainStatus,Create2Panel,RecoveryPanel}.tsx
Makefile  Dockerfile  .github/workflows/test.yml  slither.config.json  evidence/*.env
```

Después:

```text
contracts/
  foundry.toml  remappings.txt  soldeer.lock        # deps Soldeer bajo contracts/
  core/entities/SafeCreate2Validator.sol            # dominio puro solc 0.7.6 (rename 100%)
  core/use-cases/{PrepareRecovery,ExecuteRecovery,ValidateCase}.sol
  ports/driven/chain/ISafeChain.sol                 # único puerto de cadena
  adapters/driving/cli/{ValidateSafeProxy,PrepareBscRecovery,ExecuteBscRecovery,
                        SimulateBscRecovery,VerifyOwnerSignature}.s.sol
  test/{SafeCreate2Validator,SafeCreate2ValidatorInvariants,RecoveryReplay}.t.sol
app/src/
  core/entities/case.ts                             # constantes del caso (rename 100%)
  core/use-cases/recoveryFlow.ts                    # flujo puro (sin ethers/React)
  ports/chain.ts                                    # puerto UI (tipos + ChainPort)
  adapters/driven/chain/ethersChain.ts              # único importador de ethers
  adapters/driving/ui/{CasePanel,OnChainStatus,Create2Panel,RecoveryPanel}.tsx
  App.tsx  main.tsx  vite-env.d.ts                  # raíz de composición
Makefile  Dockerfile  .github/workflows/test.yml    # rutas a contracts/, misma superficie
```

## 2. Mapa viejo → nuevo (completo)

| Viejo | Nuevo | Tipo |
|---|---|---|
| `src/SafeCreate2Validator.sol` | `contracts/core/entities/SafeCreate2Validator.sol` | rename 100 %, contenido idéntico |
| `script/PrepareBscRecovery.s.sol` | `contracts/adapters/driving/cli/PrepareBscRecovery.s.sol` + `contracts/core/use-cases/PrepareRecovery.sol` | adapter fino + use-case |
| `script/ExecuteBscRecovery.s.sol` | `contracts/adapters/driving/cli/ExecuteBscRecovery.s.sol` + `contracts/core/use-cases/ExecuteRecovery.sol` | adapter fino (broadcast aquí) + use-case |
| `script/ValidateSafeProxy.s.sol` | `contracts/adapters/driving/cli/ValidateSafeProxy.s.sol` + `contracts/core/use-cases/ValidateCase.sol` | adapter fino + use-case |
| `script/SimulateBscRecovery.s.sol` | `contracts/adapters/driving/cli/SimulateBscRecovery.s.sol` | adapter driving (driver de fork; §4) |
| `script/VerifyOwnerSignature.s.sol` | `contracts/adapters/driving/cli/VerifyOwnerSignature.s.sol` | adapter driving tal cual (§4) |
| interfaces inline en scripts/tests | `contracts/ports/driven/chain/ISafeChain.sol` | puerto único |
| `test/*.t.sol` | `contracts/test/*.t.sol` | rename; replay importa el puerto |
| `foundry.toml`, `remappings.txt`, `soldeer.lock` | `contracts/foundry.toml` (dirs `src/test/script` nuevos), `contracts/remappings.txt`, `contracts/soldeer.lock` | move + config de rutas |
| `app/src/case.ts` | `app/src/core/entities/case.ts` | rename 100 % |
| `app/src/chain.ts` | `app/src/ports/chain.ts` (tipos/puerto) + `app/src/adapters/driven/chain/ethersChain.ts` (implementación) | split puerto/adaptador |
| `app/src/create2.ts` | dentro de `ethersChain.ts`; tipo `Create2Result` en el puerto, método `deriveCreate2` del puerto | adapter driven vía puerto |
| `app/src/components/*.tsx` | `app/src/adapters/driving/ui/*.tsx` | rename + imports al puerto |
| lógica de flujo en `RecoveryPanel.tsx` | `app/src/core/use-cases/recoveryFlow.ts` | extracción pura (§4) |
| — | `app/src/main.tsx` cablea `configureChainPort(ethersChainPort)` | composition root |

Los findings fechados previos **no** se reescribieron: sus rutas históricas
quedan cubiertas por este mapa.

## 3. Decisiones por puerto/adaptador

- **Un solo puerto de cadena on-chain** (`ISafeChain.sol`): las interfaces
  `ISafeProxyFactory`, `ISafeProxyFactory130`, `IGnosisSafe`, `IERC20` estaban
  duplicadas inline por script. `IERC20` es la unión de los subconjuntos por
  script (`balanceOf`/`decimals`/`transfer`); cada miembro conserva su
  selector, así que ninguna llamada cambia.
- **Use-cases como librerías `internal` sin estado**: se ejecutan en el
  contexto del script adapter. `vm.startBroadcast`/`stopBroadcast` se quedan
  en el adapter `ExecuteBscRecovery`; el dry-check (§5.4) prueba que las
  llamadas del use-case dentro del bloque se siguen registrando igual
  (deploy condicional + `balanceOf` + `execTransaction`, aborta GS026 en
  simulación sin transmitir). No hizo falta parar la extracción de Execute.
- **`ValidateCase` declara su propia interfaz del binario 0.7.6**
  (`ISafeCreate2Validator`): un fuente 0.8.x no puede importar el fuente del
  entity 0.7.6; la entity sigue sin imports. Misma interfaz que ya usaban el
  script y los tests.
- **`ExecuteRecovery` recibe un struct de memoria** (`Params`): pasar los 10
  valores como argumentos sueltos + los locals del adapter que deben sobrevivir
  al `require` final excede la pila del compilador sin IR
  (`Stack too deep`, reproducido). El struct es encapsulación interna: mismas
  llamadas al puerto, mismos orden/logs/requires en el adapter.
- **Puerto UI con singleton de composición**: `ports/chain.ts` define tipos,
  constantes BSC/cero y la interfaz `ChainPort` (+ `configureChainPort`/
  `chainPort()`); `main.tsx` (composition root) cablea `ethersChainPort`
  antes de renderizar. Los paneles driving consumen el puerto: ningún import
  directo a ethers ni a `driven` desde driving (verificado por grep, §5.7).
  El handle de wallet viaja como `unknown` opaco que el adapter interpreta.
- **`recoveryFlow.ts` puro**: validación de destino, normalización del
  `safeTxHash`, split/validación r/s/v, plantillas de comandos y criterios
  del paso 5, extraídos verbatim (textos intactos). El checksum EIP-55 se
  inyecta como función (`checksumAddress` del puerto = `ethers.getAddress`
  en el adapter): el use-case no importa ethers y la validación es
  bit-a-bit la misma de antes, incluido el mensaje que menciona getAddress.
- **Ciclo de vida de providers encapsulado en el adapter driven**: wallet
  (nunca se destruye) vs RPC descartable (se destruye al terminar la lectura
  en el adapter; antes lo hacía la UI tras el éxito). Sin cambio observable.
- **Makefile**: misma superficie de targets y variables para el operador;
  internamente cada receta entra a `contracts/` (`cd contracts && forge …` /
  working-dir podman intacto con `cd` dentro del string), y los paths de
  script/test son relativos a `contracts/`. `security-audit` corre
  `forge soldeer install` en `contracts/` y `slither contracts`.
- **CI**: sin tocar pines ni mecanismos (checkout sha256/ref por rama,
  foundryup PATH doble, Python 3.14, jobs checks/replay/security-audit/ui/
  docker-build). Solo `defaults.run.working-directory: contracts` en los jobs
  forge/slither y las rutas relativas `../evidence/…` y `../slither.config.json`.
- **Dockerfile**: contexto = raíz; `COPY contracts ./` con
  `WORKDIR /workspace/contracts`, ENTRYPOINT `forge` intacto. `.dockerignore`
  y `.gitignore` suman las rutas `contracts/dependencies` (y cache/out/
  broadcast de imagen); `slither.config.json` no cambió (sus filtros siguen
  aplicando igual bajo `contracts/`).

## 4. Desvíos justificados (no son cambios de comportamiento)

1. **Raíz `src` de Foundry = `core/entities`** (no `core/`): con
   `src = "core"`, Slither amplía su scope a los use-cases y reporta 3
   hallazgos cosméticos sobre código **relocalizado** que antes vivía en
   `script/` (fuera del scope auditado): `unused-return` en el deploy
   condicional (el script original también ignoraba el retorno) y
   `naming-convention` sobre selectores on-chain que **no** se pueden renombrar
   sin cambiar el ABI (`VERSION()`, `SAFE_PROXY_FACTORY_V1_3_0()`). Con la raíz
   en entities, el scope de Slither es el histórico exacto (solo el contrato
   auditable; 2 contratos con su interfaz inline) y el audit vuelve a 0, sin
   tocar `slither.config.json` ni lógica. Los use-cases/puerto se compilan por
   import desde scripts/tests (forge build real, §5.1). `foundry.toml`:
   `src = "core/entities"`, `script = "adapters/driving/cli"`, `test = "test"`.
2. **Sin use-case extraído para `SimulateBscRecovery` ni
   `VerifyOwnerSignature`**: el primero es un driver de fork inseparable de
   cheatcodes (`deal`/`startPrank`); el segundo construye el hash EIP-191 con
   el helper `vm` de Script. Ambos quedan como adapters driving (importan el
   puerto, como todo adapter) movidos tal cual; la justificación quedó escrita
   en el header de cada archivo. El flujo de producción sí está en
   `PrepareRecovery`/`ExecuteRecovery`.
3. **Texto en `Create2Panel`**: el subheader citaba la ruta vieja del entity;
   se actualizó a la ruta nueva (exigido por el grep de rutas vivas §5.7). Es
   el único texto UI tocado; el resto del wizard quedó verbatim, incluidas
   referencias históricas a líneas de script/Makefile que ya no coinciden en
   número (residual declarado, §6).

## 5. Verificación ejecutada (resultados reales)

Baseline pre-move en el árbol viejo: `forge fmt --check` 0, build 0
(`SafeCreate2Validator` runtime 1,929 B / initcode 1,961 B), 10/10 unit+fuzz.

1. **fmt/build** (desde `contracts/`): `forge fmt --check` → 0.
   `forge build --sizes` → 0, split solc 0.7.6 (1 archivo) vs 0.8.39 (32)
   vía `auto_detect_solc`; tamaños idénticos al baseline (1,929 / 1,961 B).
   Bytecode del entity: misma longitud; prefijo idéntico byte a byte hasta el
   hash CBOR de metadata (única diferencia: el hash cambia porque cambia la
   ruta del fuente; lógica intacta).
2. **Unit/fuzz**: `forge test --no-match-path 'test/RecoveryReplay.t.sol'`
   → **10/10 PASS** (gas por test idéntico al baseline).
3. **Replay BSC real**: con la env de `evidence/` + `BSC_RPC_URL` público,
   `forge test --match-path 'test/RecoveryReplay.t.sol'` → **1/1 PASS**
   (saldo pre 471.05467258 USDC, deploy, owners/threshold/version, sweep,
   nonce 1).
4. **Dry-checks read-only contra BSC**: `PrepareBscRecovery` imprime balance,
   calldata y `safeTxHash` (`0xd81c810b…825167`) → 0. `ValidateSafeProxy`
   predice el proxy esperado → 0. `ExecuteBscRecovery` con firma dummy
   (r=s=0, v=27) sin `--broadcast`: la traza muestra
   `startBroadcast` → `createProxyWithNonce` → `balanceOf` →
   `execTransaction` y **aborta en simulación con `GS026`** (exit 1 esperado,
   nada transmitido) — la indirección por librería no rompe el registro.
5. **Security audit**: `make security-audit` → 0 hallazgos
   (`Slither: contracts analyzed (2 contracts …), 0 result(s) found`, con la
   exclusión histórica `solc-version`).
6. **Imagen/Make/UI**: `podman build` de la imagen del repo → 0 y
   `podman run … test` (unit) → 10/10. `make podman-test` → 10/10;
   `make fmt-check build` desde raíz → 0. UI: `pnpm install --frozen-lockfile`
   → 0, `pnpm build` (tsc + vite) → 0.
7. **Greps de rutas viejas** en archivos vivos (`Makefile`,
   `.github/workflows/test.yml`, `Dockerfile`, `contracts/**`, `app/src/**`,
   `app/README.md`, `README.md`): patrones `src/SafeCreate2Validator`,
   `script/Prepare`, `app/src/components/`, `app/src/chain.ts` → **0
   coincidencias** (exit 1 del grep). Los findings fechados en
   `docs/journal/findings/2026-12-12/` están exentos (este mapa los cubre);
   este mismo archivo contiene las rutas viejas a propósito.
8. **YAML**: `yaml.safe_load` del workflow → válido; jobs
   checks/replay/security-audit con `working-directory: contracts`, ui y
   docker-build intactos.
9. **Dirección de dependencias (Clean)**:
   - `contracts/core/entities/`: sin líneas `import` (0).
   - `contracts/core/use-cases/`: solo importan
     `ports/driven/chain/ISafeChain.sol`; sin referencias a `adapters/` (0).
   - `app/src/core/`: sin imports a `ethers`, `react` ni `adapters/` (0).
   - Driving UI (`adapters/driving/ui/`): sin `from 'ethers'` (0); único
     importador de ethers en `app/src` es
     `adapters/driven/chain/ethersChain.ts`; sin imports driving→driven (0).

Superficie del Makefile intacta (mismos 25 targets; `ci` sigue siendo
fmt-check + build + test vía `contracts/`). Sin commit ni push: el diff
queda en el working tree para revisión del controller (los archivos nuevos
de puerto/use-cases/adapters driven aparecen como untracked hasta su `add`).

## 6. Riesgos residuales

- Las rutas de los findings fechados anteriores apuntan al árbol viejo: son
  historia y este finding es su mapa de reubicación.
- Textos del wizard que citan números de línea de scripts/Makefile (verbatim
  por contrato) quedaron desfasados tras el split; son solo referencias
  documentales en la UI, sin efecto funcional.
- `walletBusy` ahora se activa también en el camino sin wallet (el puerto
  responde `none` al instante): diferencia interna sin texto ni flujo visible.
- El hash CBOR de metadata del entity cambió por la nueva ruta del fuente
  (misma longitud y mismo código; ver §5.1): quien compare bytecode con el
  despliegue histórico debe ignorar el trailer de metadata.
- `docs/2509.23824v2.pdf` sigue untracked intencional, intocado.
