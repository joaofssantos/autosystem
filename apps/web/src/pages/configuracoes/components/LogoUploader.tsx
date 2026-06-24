import { CloudUpload } from '@mui/icons-material';
import { Alert, Avatar, Box, Button, CircularProgress, Stack, Typography } from '@mui/material';
import { useRef, useState } from 'react';

import { useGerarUrlLogo } from '../../../hooks/useConfiguracao.js';

async function uploadToPresignedUrl(presignedUrl: string, file: File): Promise<void> {
  const res = await fetch(presignedUrl, { method: 'PUT', headers: { 'Content-Type': file.type }, body: file });
  if (!res.ok) throw new Error('UPLOAD_FAILED');
}

export function LogoUploader(props: { logoUrl: string | null | undefined; onUploaded: (fileUrl: string) => void }) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const gerar = useGerarUrlLogo();
  const [error, setError] = useState<string | null>(null);

  const onPick = async (file: File | null) => {
    if (!file) return;
    setError(null);
    try {
      const res = await gerar.mutateAsync({ fileName: file.name, contentType: file.type || 'image/png' });
      await uploadToPresignedUrl(res.data.presignedUrl, file);
      props.onUploaded(res.data.fileUrl);
    } catch {
      setError('Erro ao enviar logo.');
    } finally {
      if (inputRef.current) inputRef.current.value = '';
    }
  };

  return (
    <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2} alignItems="center">
      <Avatar src={props.logoUrl ?? undefined} sx={{ width: 96, height: 96 }}>
        {props.logoUrl ? '' : 'O'}
      </Avatar>

      <Box sx={{ flex: 1 }}>
        {error ? <Alert severity="error" sx={{ mb: 1 }}>{error}</Alert> : null}
        <input
          ref={inputRef}
          type="file"
          accept="image/*"
          style={{ display: 'none' }}
          onChange={(e) => void onPick(e.target.files?.[0] ?? null)}
        />
        <Stack direction="row" spacing={1} alignItems="center">
          <Button startIcon={<CloudUpload />} variant="outlined" onClick={() => inputRef.current?.click()} disabled={gerar.isPending}>
            Enviar logo
          </Button>
          {gerar.isPending ? <CircularProgress size={20} /> : null}
        </Stack>
        <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 1 }}>
          Upload direto para R2 via URL assinada.
        </Typography>
      </Box>
    </Stack>
  );
}

