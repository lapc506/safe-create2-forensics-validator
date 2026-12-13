import { Card, CardContent, CardHeader, Grid, Typography, Box, Chip, Stack } from '@mui/material';
import LinkIcon from '@mui/icons-material/Link';
import { CASE } from '../../../core/entities/case';

function Field({ label, value, mono = true }: { label: string; value: string; mono?: boolean }) {
  return (
    <Box>
      <Typography variant="caption" color="text.secondary">{label}</Typography>
      <Typography variant="body2" sx={{ wordBreak: 'break-all', fontFamily: mono ? 'monospace' : undefined, fontWeight: 500 }}>
        {value}
      </Typography>
    </Box>
  );
}

export default function CasePanel() {
  return (
    <Grid container spacing={2}>
      <Grid item xs={12} md={6}>
        <Card>
          <CardHeader title="Transacción origen (World Chain)" subheader="Parámetros históricos corregidos" />
          <CardContent>
            <Grid container spacing={2}>
              <Grid item xs={12}><Field label="TX Hash" value={CASE.txHash} /></Grid>
              <Grid item xs={12} sm={6}><Field label="Bloque" value={String(CASE.worldChainBlock)} /></Grid>
              <Grid item xs={12} sm={6}><Field label="Función" value={CASE.function} mono={false} /></Grid>
              <Grid item xs={12}><Field label="Explorador" value={CASE.explorer} /></Grid>
            </Grid>
          </CardContent>
        </Card>
      </Grid>

      <Grid item xs={12} md={6}>
        <Card>
          <CardHeader title="Parámetros CREATE2" subheader="EIP-1014 + Safe v1.3.0" />
          <CardContent>
            <Stack spacing={1.5}>
              <Field label="SafeProxyFactory" value={CASE.factory} />
              <Field label="Singleton (Safe v1.3.0)" value={CASE.singleton} />
              <Field label="Owner EOA" value={CASE.ownerEoa} />
              <Field label="SALT_NONCE" value={`${CASE.saltNonce} (${CASE.saltNonceHex})`} />
            </Stack>
          </CardContent>
        </Card>
      </Grid>

      <Grid item xs={12}>
        <Card variant="outlined" sx={{ borderColor: 'primary.main' }}>
          <CardContent>
            <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2} alignItems="center" justifyContent="space-between">
              <Box>
                <Typography variant="overline" color="text.secondary">Proxy predicho (coincidencia exacta)</Typography>
                <Typography variant="h5" sx={{ fontFamily: 'monospace', wordBreak: 'break-all' }}>
                  {CASE.expectedProxy}
                </Typography>
              </Box>
              <Chip label="✓ Verificado on-chain" color="success" icon={<LinkIcon />} />
            </Stack>
          </CardContent>
        </Card>
      </Grid>
    </Grid>
  );
}
