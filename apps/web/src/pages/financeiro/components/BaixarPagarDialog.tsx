import { Alert, Button, Dialog, DialogActions, DialogContent, DialogTitle, MenuItem, Stack, TextField, Typography } from '@mui/material';
import { useState } from 'react';
import type { TituloPagarDTO } from '@oficina/shared';

import { useContas } from '../../../hooks/useFinanceiro.js';
import { useBaixarTituloPagar } from '../../../hooks/usePagar.js';
import { apiErrorMessage } from '../../../lib/errors.js';
import { formatBRL, formatDataCalendario, parseValorEntrada, valorParaCampo } from '../../../lib/money.js';

/** "-5,00" / "2,5" / "" → number, ou null se inválido. */
function parseAjuste(texto: string): number | null {
  const t = texto.trim().replace(',', '.');
  if (t === '') return 0;
  return /^-?\d+(\.\d{1,2})?$/.test(t) ? Number(t) : null;
}

/** Montar com `key={titulo.id}`: o estado começa a partir do título. */
export function BaixarPagarDialog(props: { titulo: TituloPagarDTO; onClose: () => void }) {
  const { titulo } = props;
  const baixar = useBaixarTituloPagar();
  const contas = useContas();
  const [valor, setValor] = useState(valorParaCampo(titulo.valorAberto));
  const [ajuste, setAjuste] = useState('');
  const [data, setData] = useState('');
  const [contaId, setContaId] = useState('');
  const [obs, setObs] = useState('');
  const [erro, setErro] = useState<string | null>(null);

  const valorNum = parseValorEntrada(valor);
  const ajusteNum = parseAjuste(ajuste);
  const valorInvalido = valorNum === null || valorNum <= 0;

  const confirmar = async () => {
    if (valorNum === null || valorNum <= 0 || ajusteNum === null) return;
    setErro(null);
    try {
      await baixar.mutateAsync({
        id: titulo.id,
        data: {
          valor: valorNum,
          ajuste: ajusteNum,
          ...(data ? { dataPagamento: data } : {}),
          ...(contaId ? { contaId } : {}),
          ...(obs.trim() ? { observacoes: obs.trim() } : {}),
        },
      });
      props.onClose();
    } catch (e) {
      setErro(apiErrorMessage(e, 'Erro ao baixar o título.'));
    }
  };

  return (
    <Dialog open onClose={baixar.isPending ? undefined : props.onClose} fullWidth maxWidth="xs" data-testid="pagar-baixa-dialog">
      <DialogTitle>Baixar conta a pagar</DialogTitle>
      <DialogContent>
        <Stack spacing={2} sx={{ mt: 1 }}>
          <Typography variant="body2" color="text.secondary">
            {titulo.descricao} · vence em {formatDataCalendario(titulo.vencimento)} · em aberto {formatBRL(titulo.valorAberto)}
          </Typography>
          {erro ? <Alert severity="error">{erro}</Alert> : null}
          <TextField
            label="Valor pago (R$)"
            value={valor}
            onChange={(e) => setValor(e.target.value)}
            error={valorInvalido}
            helperText={valorInvalido ? 'Informe um valor maior que zero, com até 2 casas decimais.' : 'Quanto abate do título; baixa parcial é permitida.'}
            inputProps={{ 'data-testid': 'pagar-baixa-valor' }}
          />
          <TextField
            label="Ajuste / taxa (R$)"
            value={ajuste}
            onChange={(e) => setAjuste(e.target.value)}
            error={ajusteNum === null}
            helperText="Opcional. Juros ou taxa positivo, desconto negativo; não muda o abatimento."
          />
          <TextField label="Data do pagamento" type="date" value={data} onChange={(e) => setData(e.target.value)} InputLabelProps={{ shrink: true }} helperText="Vazio = hoje" />
          <TextField select label="Conta" value={contaId} onChange={(e) => setContaId(e.target.value)} helperText="Vazio = conta do título">
            <MenuItem value="">Padrão</MenuItem>
            {(contas.data?.data ?? [])
              .filter((c) => c.ativo)
              .map((c) => (
                <MenuItem key={c.id} value={c.id}>
                  {c.nome}
                </MenuItem>
              ))}
          </TextField>
          <TextField label="Observações" value={obs} onChange={(e) => setObs(e.target.value)} multiline minRows={2} />
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={props.onClose} disabled={baixar.isPending}>
          Cancelar
        </Button>
        <Button variant="contained" onClick={confirmar} disabled={baixar.isPending || valorInvalido || ajusteNum === null} data-testid="pagar-baixa-confirmar">
          Confirmar baixa
        </Button>
      </DialogActions>
    </Dialog>
  );
}
