import { zodResolver } from '@hookform/resolvers/zod';
import {
  Alert,
  Autocomplete,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Stack,
  TextField,
  Typography,
} from '@mui/material';
import { Controller, useForm } from 'react-hook-form';
import { useEffect, useMemo } from 'react';
import { useQuery } from '@tanstack/react-query';
import { z } from 'zod';

import { type AdicionarItemInput } from '@oficina/shared';
import { useAdicionarItem } from '../../../hooks/useOs.js';
import { useFornecedores } from '../../../hooks/useFornecedores.js';
import { useCan } from '../../../lib/permissions.js';
import { textoLimite, useLimitesDaOs } from '../../../hooks/useLimites.js';
import { apiErrorMessage } from '../../../lib/errors.js';
import {
  listarFuncionarios,
  listarProdutos,
  listarTipoServicos,
  resolverTempario,
  type OsDetalhe,
} from '../../../services/os.service.js';

// Campo numérico opcional: vazio vira "não informado" (z.coerce transformaria '' em 0).
const numeroOpcional = z.preprocess((v) => (v === '' || v === null || v === undefined ? undefined : v), z.coerce.number().min(0).optional());

const FormSchema = z
  .object({
    grupoId: z.string().uuid().optional(),
    tipo: z.enum(['PECA', 'MAO_OBRA']),
    // W3-A: de onde vem a peça. "Do cliente" substitui o antigo interruptor "Fornecido pelo cliente".
    origem: z.enum(['ESTOQUE', 'COMPRA_OS', 'CLIENTE']).default('ESTOQUE'),
    produtoId: z.string().uuid().optional(),
    fornecedorId: z.string().uuid().optional(),
    custoUnitario: numeroOpcional,
    tipoServicoId: z.string().uuid().optional(),
    funcionarioId: z.string().uuid().optional(),
    descricao: z.string().min(1),
    quantidade: z.coerce.number().positive().default(1),
    precoUnitario: z.coerce.number().min(0).default(0),
    desconto: z.coerce.number().min(0).max(1).default(0),
    observacoes: z.string().optional(),
  })
  .refine(
    (d) => (d.tipo === 'PECA' ? d.origem === 'COMPRA_OS' || Boolean(d.produtoId) : Boolean(d.tipoServicoId)),
    { message: 'PECA requer produtoId; MAO_OBRA requer tipoServicoId', path: ['tipo'] },
  )
  .refine((d) => !(d.tipo === 'PECA' && d.origem === 'COMPRA_OS') || d.precoUnitario > 0, {
    message: 'Informe o preço de venda da peça comprada',
    path: ['precoUnitario'],
  });

type FormValues = z.input<typeof FormSchema>;

export function AdicionarItemDialog(props: { open: boolean; onClose: () => void; os: OsDetalhe }) {
  const adicionar = useAdicionarItem();
  const podeVerCusto = useCan('custo:ver');
  const fornecedoresQuery = useFornecedores({ page: 1, pageSize: 200, ativo: true });
  // Só ativos (a API recusa inativo/excluído com 400); o filtro no cliente cobre o `ativo` ignorado.
  const fornecedores = (fornecedoresQuery.data?.data ?? []).filter((f) => f.ativo !== false);

  const produtosQuery = useQuery({ queryKey: ['os', 'produtos'], queryFn: listarProdutos });
  const servicosQuery = useQuery({ queryKey: ['os', 'servicos'], queryFn: listarTipoServicos });
  const funcionariosQuery = useQuery({ queryKey: ['os', 'funcionarios'], queryFn: listarFuncionarios });

  const produtos = produtosQuery.data?.data ?? [];
  const servicos = servicosQuery.data?.data ?? [];
  const funcionarios = funcionariosQuery.data?.data ?? [];

  const form = useForm<FormValues>({
    resolver: zodResolver(FormSchema),
    defaultValues: {
      tipo: 'PECA',
      descricao: '',
      quantidade: 1,
      precoUnitario: 0,
      desconto: 0,
      origem: 'ESTOQUE',
    },
  });

  const tipo = form.watch('tipo');
  const limites = useLimitesDaOs(props.os.id, props.open).data?.data;
  const origem = form.watch('origem');
  const compraOs = tipo === 'PECA' && origem === 'COMPRA_OS';
  const limiteDoItem = tipo === 'MAO_OBRA' ? limites?.servicos : origem === 'CLIENTE' ? undefined : limites?.pecas;
  const produtoId = form.watch('produtoId');
  const precoUnitario = Number(form.watch('precoUnitario') ?? 0);
  const custoUnitario = form.watch('custoUnitario');
  const descontoItem = Number(form.watch('desconto') ?? 0);
  // Aviso (não bloqueia): preço de venda, já com o desconto, abaixo do custo desta compra.
  const abaixoDoCusto =
    compraOs && custoUnitario !== undefined && custoUnitario !== '' && precoUnitario * (1 - descontoItem) < Number(custoUnitario);
  const tipoServicoId = form.watch('tipoServicoId');

  useEffect(() => {
    if (tipo === 'PECA' && produtoId) {
      const p = produtos.find((x) => x.id === produtoId);
      if (p) {
        // Sugestão do produto: descrição, preço (e custo, para quem vê) — tudo editável em "Comprada para esta OS".
        form.setValue('descricao', p.nome);
        form.setValue('precoUnitario', Number(p.precoVenda ?? 0));
        if (origem === 'COMPRA_OS' && p.precoCompra != null) form.setValue('custoUnitario', Number(p.precoCompra));
      }
    }
  }, [tipo, produtoId, produtos, origem, form]);

  const veiculoAno = props.os.veiculo?.anoModelo ?? props.os.veiculo?.anoFabricacao ?? undefined;
  const resolverParams = useMemo(() => {
    if (tipo !== 'MAO_OBRA' || !tipoServicoId) return null;
    return {
      tipoServicoId,
      marca: props.os.veiculo?.marca,
      modelo: props.os.veiculo?.modelo,
      ano: veiculoAno ?? undefined,
    };
  }, [tipo, tipoServicoId, props.os.veiculo?.marca, props.os.veiculo?.modelo, veiculoAno]);

  const temparioQuery = useQuery({
    queryKey: ['os', 'resolver-tempario', resolverParams],
    queryFn: () => resolverTempario(resolverParams!),
    enabled: Boolean(resolverParams),
  });

  useEffect(() => {
    if (tipo !== 'MAO_OBRA') return;
    const tempo = temparioQuery.data?.data.tempoHoras;
    if (typeof tempo === 'number') {
      // não calcula valor aqui; apenas sugestão de horas no campo quantidade
      form.setValue('quantidade', tempo);
    }
  }, [tipo, temparioQuery.data, form]);

  const submit = form.handleSubmit(async (values) => {
    try {
      const { origem: o, fornecedorId, custoUnitario: custo, produtoId: prod, ...resto } = values;
      const payload =
        values.tipo === 'MAO_OBRA'
          ? { ...resto, produtoId: undefined }
          : {
              ...resto,
              origem: o,
              produtoId: prod || undefined,
              ...(o === 'COMPRA_OS'
                ? { fornecedorId: fornecedorId || undefined, ...(podeVerCusto && custo !== undefined ? { custoUnitario: Number(custo) } : {}) }
                : {}),
            };
      await adicionar.mutateAsync({ osId: props.os.id, data: payload as AdicionarItemInput });
    } catch {
      return; // o motivo aparece no alerta; o formulário fica como está
    }
    form.reset({ tipo: 'PECA', origem: 'ESTOQUE', descricao: '', quantidade: 1, precoUnitario: 0, desconto: 0 });
    props.onClose();
  });

  return (
    <Dialog open={props.open} onClose={props.onClose} fullWidth maxWidth="sm">
      <DialogTitle>Adicionar item</DialogTitle>
      <DialogContent>
        <Stack spacing={2} sx={{ mt: 1 }}>
          {adicionar.isError ? <Alert severity="error">{apiErrorMessage(adicionar.error, 'Erro ao adicionar item.')}</Alert> : null}
          <Controller
            control={form.control}
            name="tipo"
            render={({ field }) => (
              <TextField {...field} select SelectProps={{ native: true }} label="Tipo">
                <option value="PECA">PEÇA</option>
                <option value="MAO_OBRA">MÃO DE OBRA</option>
              </TextField>
            )}
          />

          {tipo === 'PECA' ? (
            <>
              <Controller
                control={form.control}
                name="origem"
                render={({ field }) => (
                  <TextField {...field} select SelectProps={{ native: true }} label="Origem da peça" inputProps={{ 'data-testid': 'item-origem-select' }}>
                    <option value="ESTOQUE">Do estoque</option>
                    <option value="COMPRA_OS">Comprada para esta OS</option>
                    <option value="CLIENTE">Do cliente</option>
                  </TextField>
                )}
              />
              {compraOs ? (
                <>
                  <Controller
                    control={form.control}
                    name="fornecedorId"
                    render={({ field }) => (
                      <Autocomplete
                        options={fornecedores}
                        getOptionLabel={(f) => f.nome}
                        value={fornecedores.find((f) => f.id === field.value) ?? null}
                        onChange={(_, f) => field.onChange(f?.id)}
                        renderInput={(params) => <TextField {...params} label="Fornecedor (opcional)" />}
                      />
                    )}
                  />
                  <Controller
                    control={form.control}
                    name="produtoId"
                    render={({ field }) => (
                      <Autocomplete
                        options={produtos}
                        getOptionLabel={(p) => p.nome}
                        value={produtos.find((p) => p.id === field.value) ?? null}
                        onChange={(_, p) => field.onChange(p?.id)}
                        renderInput={(params) => <TextField {...params} label="Produto (opcional)" helperText="Sem produto, descreva a peça abaixo. Comprada para esta OS não mexe no estoque." />}
                      />
                    )}
                  />
                </>
              ) : (
                <Controller
                  control={form.control}
                  name="produtoId"
                  render={({ field, fieldState }) => (
                    <TextField
                      {...field}
                      select
                      SelectProps={{ native: true }}
                      label="Produto"
                      error={!!fieldState.error}
                      helperText={fieldState.error?.message}
                    >
                      <option value="" disabled>
                        Selecione...
                      </option>
                      {produtos.map((p) => (
                        <option key={p.id} value={p.id}>
                          {p.nome}
                        </option>
                      ))}
                    </TextField>
                  )}
                />
              )}
            </>
          ) : (
            <>
              <Controller
                control={form.control}
                name="tipoServicoId"
                render={({ field, fieldState }) => (
                  <TextField
                    {...field}
                    select
                    SelectProps={{ native: true }}
                    label="Tipo de serviço"
                    error={!!fieldState.error}
                    helperText={fieldState.error?.message}
                  >
                    <option value="" disabled>
                      Selecione...
                    </option>
                    {servicos.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.nome}
                      </option>
                    ))}
                  </TextField>
                )}
              />
              <Controller
                control={form.control}
                name="funcionarioId"
                render={({ field }) => (
                  <TextField {...field} select SelectProps={{ native: true }} label="Funcionário (opcional)">
                    <option value="">—</option>
                    {funcionarios.map((f) => (
                      <option key={f.id} value={f.id}>
                        {f.nome}
                      </option>
                    ))}
                  </TextField>
                )}
              />
              <Stack direction="row" spacing={1} alignItems="center">
                <Typography variant="caption" color="text.secondary">
                  Tempário:
                </Typography>
                <Typography variant="body2" fontWeight={800}>
                  {temparioQuery.data?.data.tempoHoras ?? '—'} h
                </Typography>
                <Typography variant="caption" color="text.secondary">
                  ({temparioQuery.data?.data.fonte ?? 'manual'})
                </Typography>
              </Stack>
            </>
          )}

          <Controller
            control={form.control}
            name="descricao"
            render={({ field, fieldState }) => (
              <TextField {...field} label="Descrição" error={!!fieldState.error} helperText={fieldState.error?.message} />
            )}
          />
          <Controller
            control={form.control}
            name="quantidade"
            render={({ field, fieldState }) => (
              <TextField
                {...field}
                type="number"
                label={tipo === 'MAO_OBRA' ? 'Horas' : 'Quantidade'}
                error={!!fieldState.error}
                helperText={fieldState.error?.message}
              />
            )}
          />
          <Controller
            control={form.control}
            name="precoUnitario"
            render={({ field, fieldState }) => (
              <TextField
                {...field}
                type="number"
                label="Preço unitário"
                error={!!fieldState.error}
                helperText={
                  fieldState.error?.message ??
                  (compraOs ? 'Preço de venda desta peça' : tipo === 'PECA' ? 'Snapshot do produto (será recalculado no backend)' : undefined)
                }
              />
            )}
          />
          {compraOs && podeVerCusto ? (
            <Controller
              control={form.control}
              name="custoUnitario"
              render={({ field }) => (
                <TextField
                  {...field}
                  value={field.value ?? ''}
                  type="number"
                  label="Custo unitário"
                  helperText="Quanto a oficina pagou nesta peça (congelado no item)"
                  inputProps={{ step: '0.0001', min: 0 }}
                />
              )}
            />
          ) : null}
          {compraOs && !podeVerCusto ? (
            <Alert severity="info">O custo desta compra fica pendente para o dono ou gerente informar.</Alert>
          ) : null}
          {abaixoDoCusto ? (
            <Alert severity="warning" data-testid="aviso-preco-abaixo-custo">
              O preço de venda está abaixo do custo desta peça. Você ainda pode adicionar.
            </Alert>
          ) : null}
          <Controller
            control={form.control}
            name="desconto"
            render={({ field, fieldState }) => (
              <TextField
                {...field}
                type="number"
                label="Desconto (0–1)"
                error={!!fieldState.error}
                helperText={fieldState.error?.message ?? textoLimite(limiteDoItem)}
              />
            )}
          />
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button
          onClick={() => {
            adicionar.reset();
            props.onClose();
          }}
          disabled={adicionar.isPending}
        >
          Cancelar
        </Button>
        <Button onClick={submit} variant="contained" disabled={adicionar.isPending}>
          Adicionar
        </Button>
      </DialogActions>
    </Dialog>
  );
}
