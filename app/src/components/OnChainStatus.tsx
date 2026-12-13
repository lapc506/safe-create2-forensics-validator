import { useEffect, useState, useCallback } from 'react';
import {
  Card, CardContent, CardHeader, Grid, Button, Box, Typography, CircularProgress,
  Alert, AlertTitle, Chip, Stack, Divider,
} from '@mui/material';
import RefreshIcon from '@mui/icons-material/Refresh';
import { CASE } from '../case';
import { getProvider, fetchOnChainState, formatUnits } from '../chain';
import type { OnChainState } from '../chain';

export default function OnChainStatus() {
  const [state, setState] = useState<OnChainState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const provider = getProvider();
      const s = await fetchOnChainState(provider, CASE.expectedProxy, CASE.bscUsdcToken);
      provider.destroy?.();
      setState(s);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  return (
    <Grid container spacing={2}>
      <Grid item xs={12}>
        <Card>
          <CardHeader
            title="Estado actual en BNB Smart Chain"
            subheader={`RPC: ${import.meta.env.VITE_RPC_URL || '/rpc (proxy BSC)'} · chainId ${CASE.bscChainId}`}
            action={
              <Button startIcon={<RefreshIcon />} onClick={load} disabled={loading}>
                Actualizar
              </Button>
            }
          />
          <CardContent>
            {loading && (
              <Box sx={{ display: 'flex', justifyContent: 'center', py: 4 }}>
                <CircularProgress />
              </Box>
            )}
            {error && !loading && (
              <Alert severity="error" sx={{ mb: 2 }}>
                <AlertTitle>No se pudo consultar la cadena</AlertTitle>
                {error}
              </Alert>
            )}
            {state && !loading && (
              <Grid container spacing={3}>
                <Grid item xs={12} sm={6} md={4}>
                  <Box>
                    <Typography variant="overline" color="text.secondary">USDC retenido</Typography>
                    <Typography variant="h4" sx={{ fontWeight: 700 }}>
                      {formatUnits(state.usdcBalanceWei, state.usdcDecimals)}
                    </Typography>
                    <Typography variant="body2" color="text.secondary">Binance-Peg USDC</Typography>
                  </Box>
                </Grid>
                <Grid item xs={12} sm={6} md={4}>
                  <Box>
                    <Typography variant="overline" color="text.secondary">Código en proxy</Typography>
                    <Stack direction="row" spacing={1} alignItems="center">
                      <Typography variant="h4">{state.proxyCodeSize}</Typography>
                      <Typography variant="body2" color="text.secondary">bytes</Typography>
                    </Stack>
                    <Chip
                      size="small"
                      color={state.proxyCreated ? 'success' : 'warning'}
                      label={state.proxyCreated ? 'Proxy desplegado' : 'Aún sin desplegar'}
                      sx={{ mt: 1 }}
                    />
                  </Box>
                </Grid>
                <Grid item xs={12} sm={6} md={4}>
                  <Box>
                    <Typography variant="overline" color="text.secondary">Estado de la cuenta</Typography>
                    <Typography variant="body1">
                      Fondos en la dirección predicha, pero el contrato Safe no existe aún.
                      Los tokens están «atrapados» hasta desplegar el proxy en esa dirección exacta.
                    </Typography>
                  </Box>
                </Grid>
              </Grid>
            )}
          </CardContent>
        </Card>
      </Grid>

      <Grid item xs={12}>
        <Card variant="outlined">
          <CardContent>
            <Divider />
            <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>
              La dirección <b>{CASE.expectedProxy}</b> tiene un saldo de USDC pero <b>0 bytes</b> de bytecode.
              Esto confirma que los fondos están depositados en la dirección derivada por CREATE2 y que el proxy
              aún no se ha desplegado en BSC.
            </Typography>
          </CardContent>
        </Card>
      </Grid>
    </Grid>
  );
}
