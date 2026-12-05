import { Alert, Box, Button, Card, CardContent, Stack, TextField, Typography } from '@mui/material';
import { useState } from 'react';
import { useNavigate } from 'react-router-dom';

import { PortalRequestError, setPortalToken, solicitarOtp, verificarOtp } from '../../services/portal.service.js';
import { OtpInput } from './components/OtpInput.js';

function normalizeTelefone(v: string): string {
  return v.replace(/[^\d+]/g, '');
}

export function PortalLoginPage() {
  const nav = useNavigate();
  const [telefone, setTelefone] = useState('');
  const [otpSent, setOtpSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Trocar a chave remonta o OtpInput com os campos limpos depois de um erro.
  const [tentativa, setTentativa] = useState(0);

  const solicitar = async () => {
    setError(null);
    setBusy(true);
    try {
      await solicitarOtp(telefone);
      setOtpSent(true);
    } catch {
      setError('Erro ao solicitar OTP.');
    } finally {
      setBusy(false);
    }
  };

  const verificar = async (otp: string) => {
    setError(null);
    setBusy(true);
    try {
      const res = await verificarOtp(telefone, otp);
      setPortalToken(res.data.token);
      nav('/portal/os');
    } catch (err) {
      const bloqueado = err instanceof PortalRequestError && err.status === 429;
      setError(bloqueado ? (err.serverMessage ?? 'Muitas tentativas, aguarde alguns minutos') : 'OTP inválido ou expirado.');
      setTentativa((n) => n + 1);
    } finally {
      setBusy(false);
    }
  };

  return (
    <Box sx={{ minHeight: '100vh', display: 'grid', placeItems: 'center', p: 2, bgcolor: 'background.default' }}>
      <Card sx={{ borderRadius: 3, maxWidth: 480, width: '100%' }}>
        <CardContent>
          <Stack spacing={2}>
            <Typography variant="h5" fontWeight={900}>
              Portal do Cliente
            </Typography>
            <Typography variant="body2" color="text.secondary">
              Acesse suas ordens de serviço via código enviado por WhatsApp.
            </Typography>

            {error ? <Alert severity="error">{error}</Alert> : null}

            <TextField
              label="Telefone/WhatsApp"
              value={telefone}
              onChange={(e) => setTelefone(normalizeTelefone(e.target.value))}
              placeholder="+55 11 99999-9999"
              disabled={busy || otpSent}
            />

            {!otpSent ? (
              <Button variant="contained" onClick={() => void solicitar()} disabled={busy || telefone.trim().length < 10}>
                Enviar código
              </Button>
            ) : (
              <Stack spacing={1.5}>
                <Typography variant="subtitle2" fontWeight={900}>
                  Digite o código de 6 dígitos
                </Typography>
                <OtpInput key={tentativa} onComplete={(otp) => void verificar(otp)} disabled={busy} />
                <Button variant="text" onClick={() => setOtpSent(false)} disabled={busy}>
                  Alterar telefone
                </Button>
              </Stack>
            )}
          </Stack>
        </CardContent>
      </Card>
    </Box>
  );
}

