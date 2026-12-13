import { useEffect, useState, useCallback } from 'react';
import {
  Card, CardContent, CardHeader, Grid, Button, Box, Typography, CircularProgress,
  Alert, AlertTitle, Stack, Chip,
} from '@mui/material';
import RefreshIcon from '@mui/icons-material/Refresh';
import VerifiedIcon from '@mui/icons-material/Verified';
import { CASE } from '../case';
import { getProvider, fetchProxyCreationCode } from '../chain';
import { deriveCreate2 } from '../create2';
import type { Create2Result } from '../create2';

function Hex({ label, value }: { label: string; value: string }) {
  return (
    <Box>
      <Typography variant="caption" color="text.secondary">{label}</Typography>
      <Typography variant="body2" sx={{ fontFamily: 'monospace', wordBreak: 'break-all' }}>{value}</Typography>
    </Box>
  );
}

export default function Create2Panel() {
  const [result, setResult] = useState<Create2Result | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const provider = getProvider();
      const proxyCreationCode = await fetchProxyCreationCode(provider, CASE.factory);
      provider.destroy?.();
      const r = deriveCreate2(
        proxyCreationCode,
        CASE.singleton,
        CASE.initializer,
        CASE.saltNonce,
        CASE.factory,
      );
      setResult(r);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const match = result?.predicted.toLowerCase() === CASE.expectedProxy.toLowerCase();

  return (
    <Card>
      <CardHeader
        title="Verificación local de la dirección CREATE2"
        subheader="Mismos cálculos que src/SafeCreate2Validator.sol (EIP-1014)"
        action={
          <Button startIcon={<RefreshIcon />} onClick={load} disabled={loading}>Recalcular</Button>
        }
      />
      <CardContent>
        {loading && (
          <Box sx={{ display: 'flex', justifyContent: 'center', py: 4 }}>
            <CircularProgress />
          </Box>
        )}
        {error && !loading && (
          <Alert severity="error">
            <AlertTitle>Error</AlertTitle>{error}
          </Alert>
        )}
        {result && !loading && (
          <>
            <Stack direction="row" spacing={1} sx={{ mb: 2 }} alignItems="center">
              <Typography variant="subtitle1">Resultado:</Typography>
              {match
                ? <Chip icon={<VerifiedIcon />} label="Coincide con el proxy predicho" color="success" />
                : <Chip label="No coincide (revisar parámetros)" color="error" />}
            </Stack>
            <Grid container spacing={2}>
              <Grid item xs={12}><Hex label="Proxy creation code (bytes)" value={result.proxyCreationCode} /></Grid>
              <Grid item xs={12}><Hex label="Salt (keccak256(initHash, nonce))" value={result.salt} /></Grid>
              <Grid item xs={12}><Hex label="initCodeHash (keccak256(initCode))" value={result.initCodeHash} /></Grid>
              <Grid item xs={12}><Hex label="Dirección predicha" value={result.predicted} /></Grid>
              <Grid item xs={12}><Hex label="Dirección esperada (evidence/*.env)" value={CASE.expectedProxy} /></Grid>
            </Grid>
          </>
        )}
      </CardContent>
    </Card>
  );
}
