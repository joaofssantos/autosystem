import { Alert, Box, Button, Divider, Stack, TextField, Typography } from '@mui/material';
import { useMemo, useState } from 'react';

import { FotoUploader } from '../../checklist/components/FotoUploader.js';
import type { DiagnosticoDetalhe, MensagemChat } from '../../../hooks/useDiagnostico.js';
import { useStreamMensagem } from '../../../hooks/useDiagnostico.js';
import { MensagemIA } from './MensagemIA.js';
import { MensagemUsuario } from './MensagemUsuario.js';

function textFromMessage(m: MensagemChat): string {
  if (typeof m.content === 'string') return m.content;
  return m.content
    .filter((p) => p.type === 'text')
    .map((p) => (p.type === 'text' ? p.text : ''))
    .join('\n');
}

export function DiagnosticoChat(props: {
  diagnostico: DiagnosticoDetalhe;
  disabled?: boolean;
  onDone: () => void;
}) {
  const [conteudo, setConteudo] = useState('');
  const [fotos, setFotos] = useState<string[]>([]);

  const stream = useStreamMensagem();

  const totalMsgs = props.diagnostico.historico.length;
  const warnLimit = totalMsgs >= 45 && totalMsgs < 50;
  const limitReached = totalMsgs >= 50;

  const mensagens = useMemo(() => props.diagnostico.historico, [props.diagnostico.historico]);

  const canSend = !props.disabled && !stream.isStreaming && !limitReached && conteudo.trim().length > 0;

  return (
    <Stack sx={{ height: '100%' }}>
      {warnLimit ? <Alert severity="warning">Atenção: {totalMsgs}/50 mensagens. Próximo do limite.</Alert> : null}
      {limitReached ? <Alert severity="error">Limite de 50 mensagens atingido nesta sessão.</Alert> : null}
      {stream.error ? <Alert severity="error">{stream.error}</Alert> : null}

      <Box sx={{ flex: 1, overflowY: 'auto', pr: 1 }}>
        {mensagens.map((m, idx) =>
          m.role === 'user' ? (
            <MensagemUsuario key={`${m.timestamp}-${idx}`} text={textFromMessage(m)} timestamp={m.timestamp} />
          ) : (
            <MensagemIA key={`${m.timestamp}-${idx}`} text={textFromMessage(m)} timestamp={m.timestamp} />
          ),
        )}

        {stream.isStreaming ? <MensagemIA text={stream.texto} streaming /> : null}
      </Box>

      <Divider sx={{ my: 1.5 }} />

      <Stack spacing={1.5}>
        <TextField
          label="Mensagem"
          multiline
          minRows={3}
          value={conteudo}
          onChange={(e) => setConteudo(e.target.value)}
          disabled={props.disabled || stream.isStreaming || limitReached}
        />

        <Box>
          <Typography variant="subtitle2" fontWeight={900} sx={{ mb: 1 }}>
            Fotos (até 3)
          </Typography>
          <FotoUploader
            value={fotos}
            onChange={(urls) => {
              // O backend limita a 3; aqui garantimos também.
              setFotos(urls.slice(0, 3));
            }}
          />
        </Box>

        <Stack direction="row" spacing={1} justifyContent="flex-end">
          <Button
            variant="outlined"
            onClick={() => {
              stream.stop();
              setConteudo('');
              setFotos([]);
            }}
            disabled={stream.isStreaming}
          >
            Limpar
          </Button>
          <Button
            variant="contained"
            disabled={!canSend}
            onClick={async () => {
              const text = conteudo.trim();
              if (!text) return;
              setConteudo('');
              const fotosSend = fotos.slice(0, 3);
              setFotos([]);
              await stream.start({
                diagnosticoId: props.diagnostico.id,
                conteudo: text,
                fotos: fotosSend,
                onDone: props.onDone,
              });
            }}
          >
            Enviar
          </Button>
        </Stack>
      </Stack>
    </Stack>
  );
}

