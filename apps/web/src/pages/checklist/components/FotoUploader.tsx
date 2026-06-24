import { CloudUpload, Delete } from '@mui/icons-material';
import { Alert, Box, IconButton, LinearProgress, Stack, Typography } from '@mui/material';
import { useMemo, useRef, useState } from 'react';

import { getUploadUrl } from '../../../services/checklist.service.js';

type Uploading = { name: string; progress: number };

async function uploadToPresignedUrl(presignedUrl: string, file: File): Promise<void> {
  // Sem progresso real (fetch), apenas estado "enviando"
  const res = await fetch(presignedUrl, { method: 'PUT', headers: { 'Content-Type': file.type }, body: file });
  if (!res.ok) throw new Error('Falha no upload');
}

export function FotoUploader(props: { value: string[]; onChange: (urls: string[]) => void }) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [uploading, setUploading] = useState<Uploading | null>(null);
  const [error, setError] = useState<string | null>(null);

  const canAddMore = props.value.length < 5;

  const accept = useMemo(() => 'image/jpeg,image/png,image/webp', []);

  const onPick = async (file: File | null) => {
    if (!file) return;
    setError(null);
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      setError('Formato inválido (apenas JPEG/PNG/WEBP).');
      return;
    }
    if (!canAddMore) {
      setError('Máximo de 5 fotos por item.');
      return;
    }

    try {
      setUploading({ name: file.name, progress: 10 });
      const { data } = await getUploadUrl(file.name, file.type as any);
      setUploading({ name: file.name, progress: 50 });
      await uploadToPresignedUrl(data.presignedUrl, file);
      setUploading({ name: file.name, progress: 100 });
      props.onChange([...props.value, data.fileUrl]);
    } catch (e) {
      setError('Erro ao enviar foto.');
    } finally {
      setUploading(null);
      if (inputRef.current) inputRef.current.value = '';
    }
  };

  return (
    <Box>
      {error ? <Alert severity="error" sx={{ mb: 1 }}>{error}</Alert> : null}
      <input
        ref={inputRef}
        type="file"
        accept={accept}
        capture="environment"
        style={{ display: 'none' }}
        onChange={(e) => void onPick(e.target.files?.[0] ?? null)}
      />
      <Stack direction="row" spacing={1} alignItems="center">
        <Box
          role="button"
          tabIndex={0}
          onClick={() => inputRef.current?.click()}
          onKeyDown={(e) => (e.key === 'Enter' ? inputRef.current?.click() : undefined)}
          sx={{
            border: (t) => `1px dashed ${t.palette.divider}`,
            borderRadius: 2,
            px: 2,
            py: 1.5,
            display: 'inline-flex',
            alignItems: 'center',
            gap: 1,
            cursor: canAddMore ? 'pointer' : 'not-allowed',
            opacity: canAddMore ? 1 : 0.5,
          }}
        >
          <CloudUpload fontSize="small" />
          <Typography variant="body2">Adicionar foto</Typography>
        </Box>
        {uploading ? (
          <Stack sx={{ flex: 1 }}>
            <Typography variant="caption" color="text.secondary">
              Enviando {uploading.name}
            </Typography>
            <LinearProgress />
          </Stack>
        ) : null}
      </Stack>

      <Stack direction="row" spacing={1} sx={{ mt: 1, flexWrap: 'wrap' }} useFlexGap>
        {props.value.map((url) => (
          <Box key={url} sx={{ position: 'relative' }}>
            <Box
              component="img"
              src={url}
              alt="foto"
              sx={{ width: 88, height: 88, objectFit: 'cover', borderRadius: 2, border: (t) => `1px solid ${t.palette.divider}` }}
            />
            <IconButton
              size="small"
              color="error"
              onClick={() => props.onChange(props.value.filter((u) => u !== url))}
              sx={{ position: 'absolute', top: -10, right: -10, bgcolor: 'background.paper' }}
            >
              <Delete fontSize="small" />
            </IconButton>
          </Box>
        ))}
      </Stack>
    </Box>
  );
}

