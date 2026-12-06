import { Alert, Box, Button, Card, CardContent, FormControlLabel, Stack, Switch, TextField, Typography } from '@mui/material';
import { useEffect, useState } from 'react';

import { useAtualizarConfig, useConfiguracaoCrm } from '../../hooks/useCrm.js';

export function CrmConfigPage() {
  const q = useConfiguracaoCrm();
  const salvar = useAtualizarConfig();

  const [lembreteInatividade, setLembreteInatividade] = useState(true);
  const [diasInatividade, setDiasInatividade] = useState(90);
  const [lembreteAniversario, setLembreteAniversario] = useState(true);
  const [mensagemAniversario, setMensagemAniversario] = useState('Feliz aniversário, {nome}!');
  const [lembreteRevisao, setLembreteRevisao] = useState(true);
  const [kmAntecedencia, setKmAntecedencia] = useState(500);
  const [diasAntecedenciaPreventiva, setDiasAntecedenciaPreventiva] = useState(7);
  const [mensagemPreventiva, setMensagemPreventiva] = useState('');

  useEffect(() => {
    if (!q.data?.data) return;
    const c = q.data.data;
    setLembreteInatividade(c.lembreteInatividade);
    setDiasInatividade(c.diasInatividade);
    setLembreteAniversario(c.lembreteAniversario);
    setMensagemAniversario(c.mensagemAniversario);
    setLembreteRevisao(c.lembreteRevisao);
    setKmAntecedencia(c.kmAntecedencia);
    setDiasAntecedenciaPreventiva(c.diasAntecedenciaPreventiva);
    setMensagemPreventiva(c.mensagemPreventiva);
  }, [q.data?.data]);

  return (
    <Box>
      <Typography variant="h5" fontWeight={900} sx={{ mb: 2 }}>
        Configurações CRM
      </Typography>
      {q.isError ? <Alert severity="error">Erro ao carregar configurações.</Alert> : null}
      {salvar.isError ? <Alert severity="error">Erro ao salvar configurações.</Alert> : null}

      <Card sx={{ borderRadius: 3 }}>
        <CardContent>
          <Stack spacing={2}>
            <FormControlLabel
              control={<Switch checked={lembreteInatividade} onChange={(e) => setLembreteInatividade(e.target.checked)} />}
              label="Lembrete de inatividade"
            />
            <TextField
              label="Dias de inatividade"
              type="number"
              value={diasInatividade}
              onChange={(e) => setDiasInatividade(Number(e.target.value || 90))}
              sx={{ maxWidth: 240 }}
            />

            <FormControlLabel
              control={<Switch checked={lembreteAniversario} onChange={(e) => setLembreteAniversario(e.target.checked)} />}
              label="Lembrete de aniversário"
            />
            <TextField
              label="Mensagem de aniversário"
              value={mensagemAniversario}
              onChange={(e) => setMensagemAniversario(e.target.value)}
              helperText="Use {nome} para personalizar."
            />

            <FormControlLabel
              control={<Switch checked={lembreteRevisao} onChange={(e) => setLembreteRevisao(e.target.checked)} />}
              label="Lembrete de revisão por KM"
            />
            <TextField
              label="KM de antecedência"
              type="number"
              value={kmAntecedencia}
              onChange={(e) => setKmAntecedencia(Number(e.target.value || 500))}
              sx={{ maxWidth: 240 }}
            />
            <TextField
              label="Dias de antecedência da preventiva"
              type="number"
              value={diasAntecedenciaPreventiva}
              onChange={(e) => setDiasAntecedenciaPreventiva(Number(e.target.value || 7))}
              inputProps={{ 'data-testid': 'crm-dias-preventiva' }}
              sx={{ maxWidth: 240 }}
            />
            <TextField
              label="Mensagem de preventiva"
              value={mensagemPreventiva}
              onChange={(e) => setMensagemPreventiva(e.target.value)}
              multiline
              helperText="Use {nome}, {veiculo}, {servico} e {data}."
            />

            <Stack direction="row" justifyContent="flex-end">
              <Button
                variant="contained"
                disabled={salvar.isPending}
                onClick={() =>
                  void salvar.mutateAsync({
                    lembreteInatividade,
                    diasInatividade,
                    lembreteAniversario,
                    mensagemAniversario,
                    lembreteRevisao,
                    kmAntecedencia,
                    diasAntecedenciaPreventiva,
                    mensagemPreventiva,
                  })
                }
              >
                Salvar
              </Button>
            </Stack>
          </Stack>
        </CardContent>
      </Card>
    </Box>
  );
}

