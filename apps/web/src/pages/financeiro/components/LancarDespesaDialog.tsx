import { Alert, Button, Dialog, DialogActions, DialogContent, DialogTitle, MenuItem, Stack, TextField } from '@mui/material';
import { useEffect, useState } from 'react';
import { MAX_OCORRENCIAS, type IntervaloRecorrencia, type ModoLancamento } from '@oficina/shared';

import { useContas, useFormas } from '../../../hooks/useFinanceiro.js';
import { useFornecedores } from '../../../hooks/useFornecedores.js';
import { useCategorias, useLancarDespesa } from '../../../hooks/usePagar.js';
import { apiErrorMessage } from '../../../lib/errors.js';
import { parseValorEntrada } from '../../../lib/money.js';

const MODO_LABEL: Record<ModoLancamento, string> = { AVISTA: 'À vista', PARCELADO: 'Parcelado', RECORRENTE: 'Recorrente' };
const INTERVALO_LABEL: Record<IntervaloRecorrencia, string> = {
  SEMANAL: 'Toda semana',
  QUINZENAL: 'Toda quinzena (15 dias)',
  MENSAL: 'Todo mês',
  ANUAL: 'Todo ano',
};
type Fim = 'SEM_FIM' | 'DATA' | 'QUANTIDADE';

/** Hoje ("AAAA-MM-DD") no fuso da oficina. */
const hoje = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date());

const select = (testid: string) => ({ SelectDisplayProps: { 'data-testid': testid } as React.HTMLAttributes<HTMLDivElement> });
const inteiro = (t: string) => (/^\d+$/.test(t.trim()) ? Number(t) : null);

export function LancarDespesaDialog(props: { open: boolean; onClose: () => void }) {
  const lancar = useLancarDespesa();
  const categorias = useCategorias(props.open);
  const contas = useContas(props.open);
  const formas = useFormas(props.open);
  const fornecedores = useFornecedores({ page: 1, pageSize: 200 });

  const [descricao, setDescricao] = useState('');
  const [categoriaId, setCategoriaId] = useState('');
  const [fornecedorId, setFornecedorId] = useState('');
  const [contaId, setContaId] = useState('');
  const [formaId, setFormaId] = useState('');
  const [valor, setValor] = useState('');
  const [competencia, setCompetencia] = useState('');
  const [vencimento, setVencimento] = useState('');
  const [observacoes, setObservacoes] = useState('');
  const [modo, setModo] = useState<ModoLancamento>('AVISTA');
  const [parcelas, setParcelas] = useState('2');
  const [intervalo, setIntervalo] = useState<IntervaloRecorrencia>('MENSAL');
  const [fim, setFim] = useState<Fim>('SEM_FIM');
  const [dataFim, setDataFim] = useState('');
  const [quantidade, setQuantidade] = useState('12');
  const [erro, setErro] = useState<string | null>(null);

  useEffect(() => {
    if (!props.open) return;
    setDescricao('');
    setCategoriaId('');
    setFornecedorId('');
    setContaId('');
    setFormaId('');
    setValor('');
    setCompetencia(hoje());
    setVencimento(hoje());
    setObservacoes('');
    setModo('AVISTA');
    setParcelas('2');
    setIntervalo('MENSAL');
    setFim('SEM_FIM');
    setDataFim('');
    setQuantidade('12');
    setErro(null);
  }, [props.open]);

  const valorNum = parseValorEntrada(valor);
  const nParcelas = inteiro(parcelas);
  const nQtd = inteiro(quantidade);
  const parcelasOk = modo !== 'PARCELADO' || (nParcelas !== null && nParcelas >= 2 && nParcelas <= MAX_OCORRENCIAS);
  const fimOk =
    modo !== 'RECORRENTE' ||
    fim === 'SEM_FIM' ||
    (fim === 'DATA' ? Boolean(dataFim) : nQtd !== null && nQtd >= 1 && nQtd <= MAX_OCORRENCIAS);
  const valido =
    descricao.trim().length >= 2 && categoriaId !== '' && valorNum !== null && valorNum > 0 && competencia && vencimento && parcelasOk && fimOk;

  const salvar = async () => {
    if (!valido || valorNum === null) return;
    setErro(null);
    try {
      await lancar.mutateAsync({
        descricao: descricao.trim(),
        categoriaId,
        fornecedorId: fornecedorId || null,
        contaId: contaId || null,
        formaPagamentoId: formaId || null,
        valor: valorNum,
        dataCompetencia: competencia,
        vencimento,
        ...(observacoes.trim() ? { observacoes: observacoes.trim() } : {}),
        modo,
        ...(modo === 'PARCELADO' ? { parcelas: nParcelas! } : {}),
        ...(modo === 'RECORRENTE'
          ? { intervalo, ...(fim === 'DATA' ? { dataFim } : {}), ...(fim === 'QUANTIDADE' ? { quantidade: nQtd! } : {}) }
          : {}),
      });
      props.onClose();
    } catch (e) {
      setErro(apiErrorMessage(e, 'Erro ao lançar a despesa.'));
    }
  };

  const linha = { direction: { xs: 'column', sm: 'row' } as const, spacing: 2 };

  return (
    <Dialog open={props.open} onClose={lancar.isPending ? undefined : props.onClose} fullWidth maxWidth="sm" data-testid="despesa-dialog">
      <DialogTitle>Nova despesa</DialogTitle>
      <DialogContent>
        <Stack spacing={2} sx={{ mt: 1 }}>
          {erro ? <Alert severity="error">{erro}</Alert> : null}
          <TextField label="Descrição" value={descricao} onChange={(e) => setDescricao(e.target.value)} inputProps={{ 'data-testid': 'despesa-descricao' }} />
          <Stack {...linha}>
            <TextField select fullWidth label="Categoria" value={categoriaId} onChange={(e) => setCategoriaId(e.target.value)} SelectProps={select('despesa-categoria')}>
              {(categorias.data?.data ?? [])
                .filter((c) => c.ativa && c.tipo === 'DESPESA')
                .map((c) => (
                  <MenuItem key={c.id} value={c.id}>
                    {c.titulo}
                  </MenuItem>
                ))}
            </TextField>
            <TextField select fullWidth label="Fornecedor (opcional)" value={fornecedorId} onChange={(e) => setFornecedorId(e.target.value)}>
              <MenuItem value="">Nenhum</MenuItem>
              {(fornecedores.data?.data ?? []).map((f) => (
                <MenuItem key={f.id} value={f.id}>
                  {f.nome}
                </MenuItem>
              ))}
            </TextField>
          </Stack>
          <Stack {...linha}>
            <TextField select fullWidth label="Conta" value={contaId} onChange={(e) => setContaId(e.target.value)}>
              <MenuItem value="">Nenhuma</MenuItem>
              {(contas.data?.data ?? [])
                .filter((c) => c.ativo)
                .map((c) => (
                  <MenuItem key={c.id} value={c.id}>
                    {c.nome}
                  </MenuItem>
                ))}
            </TextField>
            <TextField select fullWidth label="Forma de pagamento (opcional)" value={formaId} onChange={(e) => setFormaId(e.target.value)}>
              <MenuItem value="">Nenhuma</MenuItem>
              {(formas.data?.data ?? [])
                .filter((f) => f.ativo)
                .map((f) => (
                  <MenuItem key={f.id} value={f.id}>
                    {f.nome}
                  </MenuItem>
                ))}
            </TextField>
          </Stack>
          <TextField select label="Lançamento" value={modo} onChange={(e) => setModo(e.target.value as ModoLancamento)} SelectProps={select('despesa-modo')}>
            {Object.entries(MODO_LABEL).map(([v, l]) => (
              <MenuItem key={v} value={v}>
                {l}
              </MenuItem>
            ))}
          </TextField>
          <Stack {...linha}>
            <TextField
              fullWidth
              label={modo === 'RECORRENTE' ? 'Valor de cada ocorrência (R$)' : 'Valor total (R$)'}
              value={valor}
              onChange={(e) => setValor(e.target.value)}
              error={valor !== '' && !valorNum}
              helperText={valor !== '' && !valorNum ? 'Maior que zero, até 2 casas decimais' : undefined}
              inputProps={{ 'data-testid': 'despesa-valor' }}
            />
            {modo === 'PARCELADO' ? (
              <TextField
                fullWidth
                label="Parcelas"
                value={parcelas}
                onChange={(e) => setParcelas(e.target.value)}
                error={!parcelasOk}
                helperText="Mensais; sobra de centavos na última"
                inputProps={{ 'data-testid': 'despesa-parcelas' }}
              />
            ) : null}
          </Stack>
          <Stack {...linha}>
            <TextField fullWidth type="date" label="Competência" value={competencia} onChange={(e) => setCompetencia(e.target.value)} InputLabelProps={{ shrink: true }} />
            <TextField
              fullWidth
              type="date"
              label={modo === 'AVISTA' ? 'Vencimento' : modo === 'PARCELADO' ? '1º vencimento' : 'Data inicial'}
              value={vencimento}
              onChange={(e) => setVencimento(e.target.value)}
              InputLabelProps={{ shrink: true }}
              inputProps={{ 'data-testid': 'despesa-vencimento' }}
            />
          </Stack>
          {modo === 'RECORRENTE' ? (
            <Stack {...linha}>
              <TextField select fullWidth label="Intervalo" value={intervalo} onChange={(e) => setIntervalo(e.target.value as IntervaloRecorrencia)} SelectProps={select('despesa-intervalo')}>
                {Object.entries(INTERVALO_LABEL).map(([v, l]) => (
                  <MenuItem key={v} value={v}>
                    {l}
                  </MenuItem>
                ))}
              </TextField>
              <TextField select fullWidth label="Término" value={fim} onChange={(e) => setFim(e.target.value as Fim)}>
                <MenuItem value="SEM_FIM">Sem fim</MenuItem>
                <MenuItem value="DATA">Até uma data</MenuItem>
                <MenuItem value="QUANTIDADE">Quantidade de vezes</MenuItem>
              </TextField>
              {fim === 'DATA' ? (
                <TextField fullWidth type="date" label="Data final" value={dataFim} onChange={(e) => setDataFim(e.target.value)} InputLabelProps={{ shrink: true }} />
              ) : null}
              {fim === 'QUANTIDADE' ? (
                <TextField fullWidth label="Quantidade" value={quantidade} onChange={(e) => setQuantidade(e.target.value)} error={!fimOk} />
              ) : null}
            </Stack>
          ) : null}
          <TextField label="Observações" value={observacoes} onChange={(e) => setObservacoes(e.target.value)} multiline minRows={2} inputProps={{ maxLength: 500 }} />
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={props.onClose} disabled={lancar.isPending}>
          Cancelar
        </Button>
        <Button variant="contained" onClick={salvar} disabled={!valido || lancar.isPending} data-testid="despesa-salvar">
          Lançar
        </Button>
      </DialogActions>
    </Dialog>
  );
}
