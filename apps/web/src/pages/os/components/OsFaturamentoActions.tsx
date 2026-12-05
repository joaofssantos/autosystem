import { Alert, Button, Dialog, DialogActions, DialogContent, DialogContentText, DialogTitle, Stack } from '@mui/material';
import { useState } from 'react';

import { useEstornarFaturamento, useFaturarOs } from '../../../hooks/useOs.js';
import { apiErrorMessage } from '../../../lib/errors.js';
import { useCan } from '../../../lib/permissions.js';
import type { StatusOs } from '../../../services/os.service.js';

/** Faturar / estornar faturamento. O servidor é a autoridade; aqui só escondemos o que não se aplica. */
export function OsFaturamentoActions(props: { osId: string; status: StatusOs; faturadaEm?: string | null }) {
  const canFaturar = useCan('financeiro:write');
  const canEstornar = useCan('financeiro:estornar');
  const faturar = useFaturarOs();
  const estornar = useEstornarFaturamento();
  const [acao, setAcao] = useState<'faturar' | 'estornar' | null>(null);

  const mostrarFaturar = canFaturar && !props.faturadaEm && (props.status === 'PRONTA' || props.status === 'ENTREGUE');
  const mostrarEstornar = canEstornar && Boolean(props.faturadaEm);
  const mutation = acao === 'estornar' ? estornar : faturar;

  const abrir = (qual: 'faturar' | 'estornar') => {
    faturar.reset();
    estornar.reset();
    setAcao(qual);
  };

  if (!mostrarFaturar && !mostrarEstornar && !acao) return null;

  return (
    <>
      <Stack direction="row" spacing={1}>
        {mostrarFaturar ? (
          <Button size="small" variant="contained" color="success" onClick={() => abrir('faturar')} data-testid="faturar-btn">
            Faturar
          </Button>
        ) : null}
        {mostrarEstornar ? (
          <Button size="small" variant="outlined" color="warning" onClick={() => abrir('estornar')} data-testid="estornar-faturamento-btn">
            Estornar faturamento
          </Button>
        ) : null}
      </Stack>

      <Dialog open={acao !== null} onClose={() => setAcao(null)} fullWidth maxWidth="xs" data-testid="faturamento-dialog">
        <DialogTitle>{acao === 'estornar' ? 'Estornar faturamento' : 'Faturar OS'}</DialogTitle>
        <DialogContent>
          <Stack spacing={2}>
            {mutation.isError ? <Alert severity="warning">{apiErrorMessage(mutation.error)}</Alert> : null}
            <DialogContentText>
              {acao === 'estornar'
                ? 'A receita desta OS volta a ser reconhecida na data de entrega.'
                : 'A receita desta OS será reconhecida hoje. Itens e desconto ficam travados.'}
            </DialogContentText>
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setAcao(null)} disabled={mutation.isPending} data-testid="faturamento-cancelar">
            Cancelar
          </Button>
          <Button
            variant="contained"
            disabled={mutation.isPending}
            data-testid="faturamento-confirmar"
            onClick={() => mutation.mutate(props.osId, { onSuccess: () => setAcao(null) })}
          >
            Confirmar
          </Button>
        </DialogActions>
      </Dialog>
    </>
  );
}
