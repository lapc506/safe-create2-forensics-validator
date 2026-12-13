# Evidencia — ci-fixloop3 + cast fixes (ronda 4)

- **Contrato:** `/tmp/opencode/bsc-recovery-orchestration/subordinate-ci-fixloop3.md`
- **Regla:** sin commit, sin push, sin tocar `app/**`. Al entrar: HEAD `b25fcb1`,
  working tree limpio salvo el PDF untracked (`fixloop3-git-before.log`).
- **StS residual preexistente** en otros targets del Makefile: se registra en §5
  y no se expandió (los comandos de esta ronda capturaron su salida a logs-ci/).

## Parte A — PATH de foundryup en el runner

**Mecanismo con cita del instalador.** Script oficial descargado a
`logs-ci/fixloop3-foundryup-init.sh`; líneas 23-25:

```sh
BASE_DIR="${XDG_CONFIG_HOME:-$HOME}"
FOUNDRY_DIR="${FOUNDRY_DIR:-$BASE_DIR/.foundry}"
FOUNDRYUP_BIN_DIR="$FOUNDRY_DIR/bin"
```

El destino depende de `XDG_CONFIG_HOME`: en el runner vale `~/.config` y el
binario quedó en `/home/runner/.config/.foundry/bin` (log del run 49054286192:
*installing foundryup to /home/runner/.config/.foundry/bin*, y exit 127
`foundryup: command not found` en el paso siguiente, que solo registró
`$HOME/.foundry/bin`). En local sin XDG el destino es `~/.foundry/bin`.

**Cambio** (solo líneas de PATH, en los 3 jobs `checks`, `replay`,
`security-audit`): el paso único `run: echo "$HOME/.foundry/bin" >> "$GITHUB_PATH"`
pasó a un solo `run: |` que registra ambos directorios:

```yaml
- run: |
    echo "$HOME/.foundry/bin" >> "$GITHUB_PATH"
    echo "$HOME/.config/.foundry/bin" >> "$GITHUB_PATH"
```

`s yaml.safe_load` exit 0 mostrando ambos directorios en los tres jobs
(`fixloop3-yaml-validity.log`). Nada más del workflow cambió en esta parte.
Que el runner encuentre `foundryup` lo prueba el próximo run real.

## Parte B — cambios (Makefile + comentarios de scripts)

### Makefile `podman-sign-recovery`

```diff
+	# Preferred alternative without shell history: cast wallet sign --no-hash --interactive "$(SAFE_TX_HASH)"
-	cast wallet sign --offline --no-hash "$(SAFE_TX_HASH)" --private-key "$(PRIVATE_KEY)"
+	cast wallet sign --no-hash "$(SAFE_TX_HASH)" --private-key "$(PRIVATE_KEY)"
```

### Makefile `podman-execute-recovery`

```diff
+	@test -n "$(BROADCASTER_PRIVATE_KEY)" || (echo "BROADCASTER_PRIVATE_KEY is required to broadcast (any funded account that only pays gas; it need not be the owner)"; exit 1)
-	... forge script script/ExecuteBscRecovery.s.sol --sig 'run(bytes32,bytes32,uint8)' $(R) $(S) $(V) --rpc-url '$(BSC_RPC_URL)' -vvv
+	... forge script script/ExecuteBscRecovery.s.sol --sig 'run(bytes32,bytes32,uint8)' $(R) $(S) $(V) --rpc-url '$(BSC_RPC_URL)' --broadcast --private-key '$(BROADCASTER_PRIVATE_KEY)' -vvv
```

El mensaje de error no imprime la llave (solo su nombre). La llave de difusión
solo paga gas; no necesita ser la owner.

### `script/PrepareBscRecovery.s.sol` (solo comentarios/texto de guía)

- Encabezado: fuera el flag inexistente y el pipe a `parse-rpc-json`; ahora:
  `cast wallet sign --no-hash $SAFE_TX_HASH --private-key ...` y la división
  verificada (`0x` + 130 hex: r = primeros 64 hex tras el `0x`, s = siguientes
  64, v = último byte 27/28).
- El `console2.log("Sign with: …")` de `run()` cita la misma forma corregida.
  Es solo el string de guía impreso; tras un primer `forge fmt --check` en
  rojo por el largo de la línea, se aplicó el wrap exacto que pide el
  formateador. Ninguna lógica, parámetro ni cómputo cambió.

### `script/ExecuteBscRecovery.s.sol` (solo comentario de encabezado)

- `--private-key ...` → `--private-key $BROADCASTER_PRIVATE_KEY`, con la
  aclaración de que esa llave solo paga gas, no necesita ser `OWNER_EOA`, y de
  que el target `podman-execute-recovery` del Makefile la exige. Calza con el
  Makefile nuevo. Sin lógica tocada (el nonce 0 hardcodeado de Prepare tampoco).

## Verificaciones dummy (resultados exactos, imagen pineada `foundry:v1.10.1`)

| Verificación | Log | Resultado |
|---|---|---|
| `cast wallet sign --help` (podman, `--entrypoint cast`) | `fixloop3-cast-wallet-sign-help.log` | exit 0; documenta `--no-hash`, `--private-key`, `-i/--interactive`; sin flag offline |
| Forma vieja con `--offline` (dummy) | `fixloop3-cast-sign-old-offline.log` | exit 2: `error: unexpected argument '--offline' found` |
| Forma nueva del Makefile (clave `0x…01`, hash `0xaa…aa`) | `fixloop3-cast-sign-new-dummy.log` | exit 0; firma `0xcf8298…33e01c` |
| Largo/división de la firma | `fixloop3-cast-sign-new-split.log` | len 132, `0x`+130 hex; r=`cf82…984f`, s=`3490…33e0`, v=`1c` (=28) |
| `forge script --help` (flags del encabezado) | `fixloop3-forge-script-help.log` (+grep) | exit 0; `--broadcast` (línea 70 del log) y `--private-key` (645) existen en v1.10.1 → sin stop-condition |
| `forge fmt --check` | `fixloop3-forge-fmt-check.log` | exit 0 (tras el wrap del string de guía; el primer intento exit 1 mostró el diff exacto) |
| `forge build --sizes` | `fixloop3-forge-build-sizes.log` | exit 0 (warnings preexistentes EVM<london / AST source) |
| Guard de execute sin `BROADCASTER_PRIVATE_KEY` | `fixloop3-execute-guard-no-broadcaster.log` | frena antes de podman: `BROADCASTER_PRIVATE_KEY is required to broadcast (any funded account that only pays gas; it need not be the owner)`, make exit 2 |
| Dry-check execute completo con dummy | `fixloop3-execute-dry-broadcast-dummy.log` | `forge script … --broadcast --private-key '0x…01'` contra BSC RPC (`bsc-dataseed.binance.org`): falla **en simulación** con `Error: script failed: GS026` (firma dummy rechazada por el Safe; el contrato anticipaba GS025/fondos, mismo tramo de fallo por firma inválida), sin `unexpected argument` |
| Sin broadcast real en el dry-check | `fixloop3-git-status-mid.log` | no existe directorio `broadcast/` tras la corrida; la llave dummy `0x…01` no tiene fondos en BSC |
| Grep residual Makefile/scripts | `fixloop3-grep-residual.log` | sin `--offline` y sin `parse-rpc-json` (0 coincidencias); `--broadcast`/`BROADCASTER_PRIVATE_KEY` en Makefile:86-87 y encabezado de Execute:53-54 |

## diff --stat de esta ronda

```
 .github/workflows/test.yml                         | 12 +++-
 Makefile                                           |  6 +-
 .../findings/2026-12-12/ci-toolchain-parity.md     | 76 ++++++++++++++++++++++
 script/ExecuteBscRecovery.s.sol                    |  4 +-
 script/PrepareBscRecovery.s.sol                    | 11 ++--
 5 files changed, 99 insertions(+), 10 deletions(-)
```

Finding: anexadas las secciones §11 (PATH/XDG) y §12 (defectos cast/make),
sin reescribir las previas. `app/**` intacto (sin modificaciones mías en
`git status`); PDF untracked intacto.

## 5. Incertidumbre residual

- **CI real no ejecutado por mí:** que `foundryup` se encuentre vía
  `~/.config/.foundry/bin` en el runner y que `checks`/`replay`/
  `security-audit` avancen solo lo prueba el próximo run del controller
  (el job `ui` ya pasó en el run anterior; los demás nunca llegaron a correr).
- **Broadcast real NO ejecutado:** el dry-check con llave dummy sin fondos
  llegó hasta la simulación (`GS026`) y abortó antes de transmitir. Que la
  forma `--broadcast --private-key $BROADCASTER_PRIVATE_KEY` del Makefile
  transmita de verdad con una firma válida de la owner y una cuenta de
  difusión fondeada queda para la corrida real del operador; no se probó
  (y probarlo exigía llave real/fondos, fuera del techo permitido). Nota
  extra: el script no usa `vm.startBroadcast` en su lógica — no se tocó por
  alcance — así que la transmisión efectiva con `--broadcast` es parte de lo
  que esa corrida real debe confirmar.
- **StS residual preexistente sin expandir:** otros targets del Makefile
  siguen descartando streams al dispositivo nulo (p. ej. `podman-cache:53` y
  la sonda de `podman-simulate-bsc-fork:71`, ya registrados en el finding §8);
  esta ronda no los tocó. El target `podman-execute-recovery` depende de
  `podman-cache`, cuyo paso previo no produce salida observable en esta
  corrida (el volumen ya existía).
