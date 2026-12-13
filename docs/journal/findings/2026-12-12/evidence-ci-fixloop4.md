# Evidencia — Execute broadcast logic (ronda 5)

- **Contrato:** `/tmp/opencode/bsc-recovery-orchestration/subordinate-ci-fixloop4.md`
- **Regla:** sin commit, sin push. Al entrar: HEAD `a6624a4`, limpio salvo el PDF
  untracked (`fixloop4-git-before.log`). Solo toqué los 2 archivos en scope.

## Por qué el flag CLI solo no bastaba

`forge script --broadcast` únicamente transmite las transacciones enviadas
dentro de un bloque `vm.startBroadcast()`/`vm.stopBroadcast()`. El script no
abría ninguno: todo el flujo corría en simulación y nada salía a la red, aunque
el Makefile ya pasaba `--broadcast --private-key $BROADCASTER_PRIVATE_KEY`.
Confirmado leyendo `ExecuteBscRecovery.s.sol::run()` antes del cambio.

## Firma citada en el forge-std fijado

`dependencies/forge-std-1.17.0` (`fixloop4-startbroadcast-grep.log`):

- `src/Vm.sol:1505` — `function startBroadcast() external;` (sin argumentos)
- `src/Vm.sol:1516` — `function stopBroadcast() external;`

(Hay overloads con `address signer`/`uint256 privateKey` en 1509/1513; se usó la
sin-argumentos porque la cuenta de difusión la aporta la CLI del Makefile: el
script no lee ninguna llave ni variable de llave.)

## Cambio aplicado (diff del script)

```diff
+ * The script opens the broadcast block itself (vm.startBroadcast() /
+ * vm.stopBroadcast(), no arguments): only the calls inside that block are
+ * transmitted. The broadcaster key never enters the script; it comes from
+ * the CLI (--private-key $BROADCASTER_PRIVATE_KEY, see Makefile).
@@ run():
+        // One broadcast block covers both state-changing calls ... Sanity
+        // requires and the final log run after stopBroadcast, outside the block.
+        vm.startBroadcast();
         if (expectedProxy.code.length == 0) {
             ISafeProxyFactory(factory).createProxyWithNonce(singleton, initializer, saltNonce);
-            require(expectedProxy.code.length > 0, "Deploy failed");
         }
         uint256 balance = IERC20(BSC_USDC).balanceOf(expectedProxy);
-        require(balance > 0, "No USDC balance");
         ... execTransaction(...)
+        vm.stopBroadcast();
+        require(expectedProxy.code.length > 0, "Deploy failed");
+        require(balance > 0, "No USDC balance");
         require(ok, "Safe execTransaction failed");
         require(...balanceOf(...) == 0, "Proxy not swept");
```

**Forma elegida (una línea):** un solo bloque que abre antes del deploy
condicional y cierra tras `execTransaction` — las lecturas intermedias
(`code.length`, `balanceOf`) y los cómputos puros (`transferCalldata`, `sig`)
quedan dentro, de modo que todo lo que cambia estado está dentro y todo
`require`/log queda fuera, después del `stopBroadcast()`. No se tocó el cálculo
de firma, destino, montos, la interfaz `run(r,s,v)` ni `PrepareBscRecovery`.

## Verificaciones (todo dummy: r=s=0x…01, v=27, destino 0x…dEaD, RPC BSC)

| # | Verificación | Log | Resultado exacto |
|---|---|---|---|
| 1 | Signatura en forge-std | `fixloop4-startbroadcast-grep.log` | `Vm.sol:1505` startBroadcast(), `:1516` stopBroadcast() |
| 2 | `forge fmt --check` | `fixloop4-forge-fmt-check.log` | exit 0 |
| 2 | `forge build --sizes` | `fixloop4-forge-build-sizes.log` | exit 0 |
| 3 | `forge test --no-match-path test/RecoveryReplay.t.sol` | `fixloop4-forge-test-unit.log` | exit 0 — 10 passed, 0 failed |
| 4 | Dry-check simulación **sin** `--broadcast` | `fixloop4-dry-simulation.log` | exit 1; trace: `VM::startBroadcast()` → deploy simulado → `balanceOf` = 471054672580000000000 → `execTransaction` → `Revert GS026`, `Error: script failed: GS026`. Lógica de negocio intacta (misma aborta que antes del cambio) |
| 5 | Dry-check **con** `--broadcast --private-key 0x…01` (dummy sin fondos, vía target del Makefile en la imagen pineada) | `fixloop4-dry-broadcast-dummy.log` | exit 2 de make; llega a la llamada del Safe (`execTransaction` ×2 en el trace, incl. delegatecall) y aborta en simulación con `GS026` **antes de transmitir**: sin `unexpected argument`, sin hashes de envío |
| 5 | Sin artefactos de broadcast | `fixloop4-status-after-dry.log` | no existe directorio `broadcast/`; grep de señales de transmisión (`Transactions broadcasted`, `unexpected argument`, `Hash:`, onchain…) en el log: ninguna. No se disparó la stop-condition (forge no intentó transmitir nada) |
| 6 | `git status --short` final | `fixloop4-git-final.log` | solo `script/ExecuteBscRecovery.s.sol` y el finding modificados + PDF untracked preexistente; ningún `broadcast/` (también está en `.gitignore`) ni archivos fuera de scope |

## Archivos cambiados

```
 .../findings/2026-12-12/ci-toolchain-parity.md | 37 ++++++++++++++++++++++
 script/ExecuteBscRecovery.s.sol                | 18 +++++++++--
 2 files changed, 53 insertions(+), 2 deletions(-)
```

Finding: anexada la sección §13 (por qué el flag solo no bastaba, bloque
agregado, evidencia dry, residual = transmisión real del operador). Makefile,
`.github/**`, `app/**` y Prepare sin tocar en esta ronda.

## Incertidumbre residual (honesta)

- **Transmisión real NO ejecutada ni probada:** exige firma válida de la owner
  y una cuenta de difusión fondeada del operador (fuera de esta ronda). Lo
  probado es que el bloque existe, que ambas llamadas estado-cambiantes
  quedaron dentro, y que con firma dummy la simulación aborta antes de enviar
  (en ambos modos, con y sin `--broadcast`).
- En una corrida real, tras la simulación forge enviará cada transacción del
  bloque por separado (deploy si falta el proxy y luego `execTransaction`):
  esa secuencia on-chain, sus confirmaciones y el barrido final (nonce/balance
  que relee la UI paso 5) solo se verifican en la ejecución del operador.
- Si el proxy ya existiera, el bloque solo transmitiría `execTransaction`;
  el sender sería la cuenta de `--private-key` del Makefile en ambos casos.
