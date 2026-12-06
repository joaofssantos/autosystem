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
  const [mensagemCobranca, setMensagemCobranca] = useState('');
  const [diasEntreCobrancas, setDiasEntreCobrancas] = useState(7);
  const [cobrancaAutomatica, setCobrancaAutomatica] = useState(false);
  const [diasAtrasoMinimo, setDiasAtrasoMinimo] = useState(3);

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
    setMensagemCobranca(c.mensagemCobranca);
    setDiasEntreCobrancas(c.diasEntreCobrancas);
    setCobrancaAutomatica(c.cobrancaAutomatica);
    setDiasAtrasoMinimo(c.diasAtrasoMinimo);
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

            <TextField
              label="Mensagem de cobrança"
              value={mensagemCobranca}
              onChange={(e) => setMensagemCobranca(e.target.value)}
              multiline
              error={mensagemCobranca.length < 1 || mensagemCobranca.length > 500}
              inputProps={{ 'data-testid': 'crm-mensagem-cobranca' }}
              helperText="Use {nome}, {valor}, {vencimento}, {parcelas} e {origem}. De 1 a 500 caracteres."
            />
            <TextField
              label="Dias entre cobranças"
              type="number"
              value={diasEntreCobrancas}
              onChange={(e) => setDiasEntreCobrancas(Number(e.target.value || 7))}
              inputProps={{ min: 1, max: 90, 'data-testid': 'crm-dias-entre-cobrancas' }}
              helperText="Intervalo mínimo entre duas cobranças do mesmo cliente (1 a 90)."
              sx={{ maxWidth: 280 }}
            />
            <FormControlLabel
              control={<Switch checked={cobrancaAutomatica} onChange={(e) => setCobrancaAutomatica(e.target.checked)} inputProps={{ 'data-testid': 'crm-cobranca-automatica' } as never} />}
              label="Cobrança automática diária de inadimplentes"
            />
            <TextField
              label="Dias de atraso mínimo para cobrar"
              type="number"
              value={diasAtrasoMinimo}
              onChange={(e) => setDiasAtrasoMinimo(Number(e.target.value || 0))}
              inputProps={{ min: 0, max: 365 }}
              disabled={!cobrancaAutomatica}
              sx={{ maxWidth: 280 }}
            />

            <Stack direction="row" justifyContent="flex-end">
              <Button
                variant="contained"
                disabled={salvar.isPending || mensagemCobranca.length < 1 || mensagemCobranca.length > 500}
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
                    mensagemCobranca,
                    diasEntreCobrancas,
                    cobrancaAutomatica,
                    diasAtrasoMinimo,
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

