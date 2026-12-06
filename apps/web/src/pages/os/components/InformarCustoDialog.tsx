import { Alert, Autocomplete, Button, Dialog, DialogActions, DialogContent, DialogTitle, Stack, TextField } from '@mui/material';
import { useEffect, useState } from 'react';

import { useFornecedores } from '../../../hooks/useFornecedores.js';
import { useInformarCustoItem } from '../../../hooks/useOs.js';
import { apiErrorMessage } from '../../../lib/errors.js';
import type { OsItemRow } from '../../../services/os.service.js';

/** W3-A (M-1): informa ou corrige o custo da peça comprada para a OS (qualquer status, não mexe no total). */
export function InformarCustoDialog(props: { open: boolean; onClose: () => void; osId: string; item: OsItemRow }) {
  const informar = useInformarCustoItem();
  const fornecedoresQuery = useFornecedores({ page: 1, pageSize: 200, ativo: true });
  const ativos = (fornecedoresQuery.data?.data ?? []).filter((f) => f.ativo !== false);
  // N2 (W3-A): o fornecedor já gravado continua aparecendo mesmo inativo ("(inativo)"): dá para mantê-lo, trocar ou limpar.
  const gravado = props.item.fornecedor ?? null;
  const gravadoInativo = gravado !== null && !ativos.some((f) => f.id === gravado.id);
  const fornecedores: Array<{ id: string; nome: string; inativo?: boolean }> = gravadoInativo
    ? [{ id: gravado!.id, nome: gravado!.nome, inativo: true }, ...ativos]
    : ativos;
  const [custo, setCusto] = useState('');
  const [fornecedorId, setFornecedorId] = useState<string | null>(props.item.fornecedor?.id ?? null);

  useEffect(() => {
    if (props.open) {
      setCusto(props.item.custoUnitario != null ? String(Number(props.item.custoUnitario)) : '');
      setFornecedorId(props.item.fornecedor?.id ?? null);
      informar.reset();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [props.open]);

  const valor = custo.trim() === '' ? NaN : Number(custo.replace(',', '.'));
  const valido = Number.isFinite(valor) && valor >= 0;

  return (
    <Dialog open={props.open} onClose={props.onClose} fullWidth maxWidth="xs">
      <DialogTitle>Informar custo da peça</DialogTitle>
      <DialogContent>
        <Stack spacing={2} sx={{ pt: 1 }}>
          <Alert severity="info">O custo não altera o total da OS, o estoque nem os pagamentos: só o CMV.</Alert>
          {informar.isError ? <Alert severity="error">{apiErrorMessage(informar.error, 'Erro ao informar o custo.')}</Alert> : null}
          <TextField
            label="Custo unitário"
            type="number"
            value={custo}
            onChange={(e) => setCusto(e.target.value)}
            inputProps={{ min: 0, step: '0.0001' }}
            autoFocus
            required
          />
          <Autocomplete
            options={fornecedores}
            getOptionLabel={(f) => (f.inativo ? `${f.nome} (inativo)` : f.nome)}
            value={fornecedores.find((f) => f.id === fornecedorId) ?? null}
            onChange={(_, f) => setFornecedorId(f?.id ?? null)}
            renderInput={(params) => <TextField {...params} label="Fornecedor (opcional)" />}
          />
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={props.onClose}>Cancelar</Button>
        <Button
          variant="contained"
          disabled={!valido || informar.isPending}
          onClick={() =>
            informar.mutate(
              { osId: props.osId, itemId: props.item.id, custoUnitario: valor, fornecedorId },
              { onSuccess: props.onClose },
            )
          }
        >
          Salvar custo
        </Button>
      </DialogActions>
    </Dialog>
  );
}
