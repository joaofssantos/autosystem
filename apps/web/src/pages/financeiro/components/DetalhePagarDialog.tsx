import {
  Alert,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Divider,
  MenuItem,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  TextField,
  Typography,
} from '@mui/material';
import { useState } from 'react';
import type { EscopoParcela, TituloPagarDTO } from '@oficina/shared';

import { ConfirmDialog } from '../../../components/ConfirmDialog.js';
import { useCancelarTituloPagar, useEditarTituloPagar, useEstornarBaixaPagar, useTituloPagar } from '../../../hooks/usePagar.js';
import { apiErrorMessage } from '../../../lib/errors.js';
import { formatBRL, formatDataCalendario, parseValorEntrada, valorParaCampo } from '../../../lib/money.js';
import { useCan } from '../../../lib/permissions.js';

type Acao = { tipo: 'estornar'; baixaId: string } | { tipo: 'cancelar' };

function Edicao(props: { titulo: TituloPagarDTO; onErro: (e: string | null) => void }) {
  const { titulo } = props;
  const editar = useEditarTituloPagar();
  const cancelar = useCancelarTituloPagar();
  const canWrite = useCan('financeiro:write');
  const canEstornar = useCan('financeiro:estornar');
  const [escopo, setEscopo] = useState<EscopoParcela>('ESTA');
  const [valor, setValor] = useState(valorParaCampo(titulo.valor));
  const [vencimento, setVencimento] = useState(titulo.vencimento);
  const [confirmar, setConfirmar] = useState(false);
  const valorNum = parseValorEntrada(valor);
  const seguintes = escopo === 'ESTA_E_SEGUINTES';

  const salvar = async () => {
    if (!valorNum) return;
    props.onErro(null);
    try {
      await editar.mutateAsync({
        id: titulo.id,
        data: {
          escopo,
          ...(valorNum !== Number(titulo.valor) ? { valor: valorNum } : {}),
          ...(!seguintes && vencimento !== titulo.vencimento ? { vencimento } : {}),
        },
      });
    } catch (e) {
      props.onErro(apiErrorMessage(e, 'Erro ao alterar a parcela.'));
    }
  };

  return (
    <Stack spacing={2}>
      <Typography fontWeight={900}>Alterar ou cancelar</Typography>
      {titulo.modo === 'RECORRENTE' ? (
        <TextField
          select
          size="small"
          label="Aplicar a"
          value={escopo}
          onChange={(e) => setEscopo(e.target.value as EscopoParcela)}
          SelectProps={{ SelectDisplayProps: { 'data-testid': 'pagar-escopo' } as React.HTMLAttributes<HTMLDivElement> }}
        >
          <MenuItem value="ESTA">Só esta</MenuItem>
          <MenuItem value="ESTA_E_SEGUINTES">Esta e as seguintes</MenuItem>
        </TextField>
      ) : null}
      <Stack direction={{ xs: 'column', sm: 'row' }} spacing={2}>
        <TextField size="small" label="Valor (R$)" value={valor} onChange={(e) => setValor(e.target.value)} error={!valorNum} disabled={!canWrite} />
        <TextField
          size="small"
          type="date"
          label="Vencimento"
          value={vencimento}
          onChange={(e) => setVencimento(e.target.value)}
          InputLabelProps={{ shrink: true }}
          disabled={!canWrite || seguintes}
          helperText={seguintes ? 'Vencimento só parcela por parcela' : undefined}
        />
      </Stack>
      <Stack direction="row" spacing={1}>
        {canWrite ? (
          <Button variant="outlined" onClick={salvar} disabled={!valorNum || !vencimento || editar.isPending} data-testid="pagar-salvar-parcela-btn">
            Salvar alteração
          </Button>
        ) : null}
        {canEstornar ? (
          <Button color="error" onClick={() => setConfirmar(true)} data-testid="pagar-cancelar-parcela-btn">
            Cancelar parcela
          </Button>
        ) : null}
      </Stack>
      <ConfirmDialog
        open={confirmar}
        title="Cancelar parcela"
        message={seguintes ? 'Cancelar esta e as seguintes em aberto? A recorrência deixa de gerar novas.' : 'Cancelar só esta parcela?'}
        loading={cancelar.isPending}
        confirmTestId="pagar-confirmar-acao"
        onCancel={() => setConfirmar(false)}
        onConfirm={async () => {
          props.onErro(null);
          try {
            await cancelar.mutateAsync({ id: titulo.id, escopo });
          } catch (e) {
            props.onErro(apiErrorMessage(e, 'Erro ao cancelar a parcela.'));
          }
          setConfirmar(false);
        }}
      />
    </Stack>
  );
}

export function DetalhePagarDialog(props: { id: string; onClose: () => void }) {
  const q = useTituloPagar(props.id);
  const estornar = useEstornarBaixaPagar();
  const canEstornar = useCan('financeiro:estornar');
  const canWrite = useCan('financeiro:write');
  const [acao, setAcao] = useState<Acao | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const t = q.data?.data;
  const alteravel = t && t.situacao === 'ABERTO' && Number(t.valorPago) === 0;

  return (
    <Dialog open onClose={props.onClose} fullWidth maxWidth="sm" data-testid="pagar-detalhe-dialog">
      <DialogTitle>{t ? t.descricao : 'Conta a pagar'}</DialogTitle>
      <DialogContent>
        <Stack spacing={2}>
          {q.isError ? <Alert severity="error">{apiErrorMessage(q.error, 'Erro ao carregar o título.')}</Alert> : null}
          {erro ? <Alert severity="error">{erro}</Alert> : null}
          {t ? (
            <>
              <Typography variant="body2" color="text.secondary" data-testid="pagar-detalhe-aberto">
                Valor {formatBRL(t.valor)} · em aberto {formatBRL(t.valorAberto)} · vence em {formatDataCalendario(t.vencimento)} · competência{' '}
                {formatDataCalendario(t.dataCompetencia)}
              </Typography>
              {t.observacoes ? <Typography variant="body2">{t.observacoes}</Typography> : null}
              <Typography fontWeight={900}>Baixas</Typography>
              {t.baixas.length === 0 ? (
                <Typography variant="body2">Nenhuma baixa.</Typography>
              ) : (
                <Table size="small">
                  <TableHead>
                    <TableRow>
                      <TableCell>Data</TableCell>
                      <TableCell align="right">Valor</TableCell>
                      <TableCell align="right">Ajuste</TableCell>
                      <TableCell align="right">Saiu da conta</TableCell>
                      <TableCell />
                    </TableRow>
                  </TableHead>
                  <TableBody>
                    {t.baixas.map((b) => (
                      <TableRow key={b.id}>
                        <TableCell>{formatDataCalendario(b.dataPagamento)}</TableCell>
                        <TableCell align="right">{formatBRL(b.valor)}</TableCell>
                        <TableCell align="right">{formatBRL(b.ajuste)}</TableCell>
                        <TableCell align="right">{formatBRL(b.totalPago)}</TableCell>
                        <TableCell align="right">
                          {b.estornadaEm ? (
                            'Estornada'
                          ) : canEstornar ? (
                            <Button size="small" color="error" onClick={() => setAcao({ tipo: 'estornar', baixaId: b.id })} data-testid="pagar-estornar-btn">
                              Estornar
                            </Button>
                          ) : null}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
              {alteravel && (canWrite || canEstornar) ? (
                <>
                  <Divider />
                  <Edicao key={`${t.id}:${t.valor}:${t.vencimento}`} titulo={t} onErro={setErro} />
                </>
              ) : null}
            </>
          ) : null}
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={props.onClose} data-testid="pagar-detalhe-fechar">
          Fechar
        </Button>
      </DialogActions>
      <ConfirmDialog
        open={acao?.tipo === 'estornar'}
        title="Estornar baixa"
        message="O valor volta a ficar em aberto."
        loading={estornar.isPending}
        confirmTestId="pagar-confirmar-acao"
        onCancel={() => setAcao(null)}
        onConfirm={async () => {
          if (acao?.tipo !== 'estornar') return;
          setErro(null);
          try {
            await estornar.mutateAsync(acao.baixaId);
          } catch (e) {
            setErro(apiErrorMessage(e, 'Erro ao estornar a baixa.'));
          }
          setAcao(null);
        }}
      />
    </Dialog>
  );
}
