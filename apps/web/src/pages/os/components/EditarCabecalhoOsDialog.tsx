import { Alert, Button, Dialog, DialogActions, DialogContent, DialogTitle } from '@mui/material';
import { useEffect, useState } from 'react';

import { useAtualizarOs } from '../../../hooks/useOs.js';
import { apiErrorMessage } from '../../../lib/errors.js';
import type { OsDetalhe } from '../../../services/os.service.js';
import { CamposCabecalhoOs, type CamposCabecalho } from './CamposCabecalhoOs.js';

const daOs = (os: OsDetalhe): CamposCabecalho => ({
  tipoOsId: os.tipoOsId ?? null,
  prioridade: os.prioridade ?? false,
  nivelTanque: os.nivelTanque ?? null,
  controleInterno: os.controleInterno ?? '',
});

/** W3-B: tipo, prioridade, tanque e controle interno são dados de cabeçalho — valem até em OS entregue e faturada. */
export function EditarCabecalhoOsDialog(props: { open: boolean; onClose: () => void; os: OsDetalhe }) {
  const atualizar = useAtualizarOs();
  const [valor, setValor] = useState<CamposCabecalho>(daOs(props.os));
  useEffect(() => {
    if (props.open) {
      setValor(daOs(props.os));
      atualizar.reset();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.open]);

  return (
    <Dialog open={props.open} onClose={props.onClose} fullWidth maxWidth="sm">
      <DialogTitle>Dados da OS</DialogTitle>
      <DialogContent sx={{ pt: 2 }}>
        {atualizar.isError ? (
          <Alert severity="error" sx={{ mb: 2 }}>
            {apiErrorMessage(atualizar.error, 'Erro ao salvar os dados da OS.')}
          </Alert>
        ) : null}
        <CamposCabecalhoOs value={valor} onChange={setValor} tipoAtual={props.os.tipoOs} />
      </DialogContent>
      <DialogActions>
        <Button onClick={props.onClose}>Cancelar</Button>
        <Button
          variant="contained"
          disabled={atualizar.isPending}
          data-testid="os-cabecalho-salvar"
          onClick={() =>
            atualizar.mutate(
              {
                id: props.os.id,
                data: {
                  tipoOsId: valor.tipoOsId,
                  prioridade: valor.prioridade,
                  nivelTanque: valor.nivelTanque,
                  controleInterno: valor.controleInterno.trim() === '' ? null : valor.controleInterno,
                },
              },
              { onSuccess: props.onClose },
            )
          }
        >
          Salvar
        </Button>
      </DialogActions>
    </Dialog>
  );
}
