import { Add, Delete, Edit } from '@mui/icons-material';
import {
  Alert,
  Box,
  Button,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  IconButton,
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
import { GRUPO_DRE_ROTULO, type CategoriaFinanceiraDTO, type GrupoDre, type NaturezaGasto, type TipoCategoriaFinanceira, type TipoGasto } from '@oficina/shared';

import { ConfirmDialog } from '../../../components/ConfirmDialog.js';
import {
  useAtualizarCategoria,
  useCategorias,
  useCriarCategoria,
  useDefinirCategoriaComissao,
  useDefinirCategoriaMarca,
  useRemoverCategoria,
} from '../../../hooks/usePagar.js';
import { apiErrorMessage } from '../../../lib/errors.js';
import { useCan } from '../../../lib/permissions.js';

const NATUREZA: Record<NaturezaGasto, string> = { FIXA: 'Fixa', VARIAVEL: 'Variável' };
const GASTO: Record<TipoGasto, string> = { CUSTO: 'Custo', DESPESA: 'Despesa' };
const TIPO: Record<TipoCategoriaFinanceira, string> = { DESPESA: 'Despesa', RECEITA: 'Receita' };

const opcoes = (map: Record<string, string>) =>
  Object.entries(map).map(([v, l]) => (
    <MenuItem key={v} value={v}>
      {l}
    </MenuItem>
  ));

/** Montar com `key`: o estado começa a partir da categoria editada. */
function CategoriaDialog(props: { categoria: CategoriaFinanceiraDTO | null; todas: CategoriaFinanceiraDTO[]; onClose: () => void }) {
  const { categoria } = props;
  const criar = useCriarCategoria();
  const atualizar = useAtualizarCategoria();
  const [titulo, setTitulo] = useState(categoria?.titulo ?? '');
  const [cor, setCor] = useState(categoria?.cor ?? '#607d8b');
  const [tipo, setTipo] = useState<TipoCategoriaFinanceira>(categoria?.tipo ?? 'DESPESA');
  const [natureza, setNatureza] = useState<NaturezaGasto>(categoria?.natureza ?? 'FIXA');
  const [tipoGasto, setTipoGasto] = useState<TipoGasto>(categoria?.tipoGasto ?? 'DESPESA');
  const [grupoPaiId, setGrupoPaiId] = useState(categoria?.grupoPaiId ?? '');
  const [grupoDre, setGrupoDre] = useState<GrupoDre | ''>(categoria?.grupoDre ?? '');
  const [erro, setErro] = useState<string | null>(null);
  const busy = criar.isPending || atualizar.isPending;
  const despesa = tipo === 'DESPESA';

  const salvar = async () => {
    setErro(null);
    const body = { titulo: titulo.trim(), cor, grupoPaiId: grupoPaiId || null, grupoDre: grupoDre || null, ...(despesa ? { natureza, tipoGasto } : {}) };
    try {
      if (categoria) await atualizar.mutateAsync({ id: categoria.id, data: body });
      else await criar.mutateAsync({ ...body, tipo });
      props.onClose();
    } catch (e) {
      setErro(apiErrorMessage(e, 'Erro ao salvar a categoria.'));
    }
  };

  return (
    <Dialog open onClose={busy ? undefined : props.onClose} fullWidth maxWidth="xs" data-testid="categoria-dialog">
      <DialogTitle>{categoria ? 'Editar categoria' : 'Nova categoria'}</DialogTitle>
      <DialogContent>
        <Stack spacing={2} sx={{ mt: 1 }}>
          {erro ? <Alert severity="error">{erro}</Alert> : null}
          <TextField label="Título" value={titulo} onChange={(e) => setTitulo(e.target.value)} inputProps={{ 'data-testid': 'categoria-titulo' }} />
          <TextField label="Cor" type="color" value={cor} onChange={(e) => setCor(e.target.value)} />
          <TextField select label="Tipo" value={tipo} disabled={Boolean(categoria)} onChange={(e) => { setTipo(e.target.value as TipoCategoriaFinanceira); setGrupoPaiId(''); }}>
            {opcoes(TIPO)}
          </TextField>
          {despesa ? (
            <Stack direction="row" spacing={2}>
              <TextField select fullWidth label="Natureza" value={natureza} onChange={(e) => setNatureza(e.target.value as NaturezaGasto)}>
                {opcoes(NATUREZA)}
              </TextField>
              <TextField select fullWidth label="Custo ou despesa" value={tipoGasto} onChange={(e) => setTipoGasto(e.target.value as TipoGasto)}>
                {opcoes(GASTO)}
              </TextField>
            </Stack>
          ) : null}
          <TextField select label="Grupo no DRE" value={grupoDre} onChange={(e) => setGrupoDre(e.target.value as GrupoDre | '')} inputProps={{ 'data-testid': 'categoria-grupo-dre' }} data-testid="categoria-grupo-dre-campo" helperText="Sem grupo, a categoria entra em &quot;Sem classificação&quot;.">
            <MenuItem value="">Sem grupo</MenuItem>
            {opcoes(GRUPO_DRE_ROTULO)}
          </TextField>
          <TextField select label="Grupo (opcional)" value={grupoPaiId} onChange={(e) => setGrupoPaiId(e.target.value)}>
            <MenuItem value="">Sem grupo</MenuItem>
            {props.todas
              .filter((c) => c.tipo === tipo && !c.grupoPaiId && c.id !== categoria?.id)
              .map((c) => (
                <MenuItem key={c.id} value={c.id}>
                  {c.titulo}
                </MenuItem>
              ))}
          </TextField>
        </Stack>
      </DialogContent>
      <DialogActions>
        <Button onClick={props.onClose} disabled={busy}>
          Cancelar
        </Button>
        <Button variant="contained" onClick={salvar} disabled={busy || titulo.trim().length < 2} data-testid="categoria-salvar">
          Salvar
        </Button>
      </DialogActions>
    </Dialog>
  );
}

export function CategoriasSection(props: { canConfig: boolean }) {
  const q = useCategorias();
  const atualizar = useAtualizarCategoria();
  const remover = useRemoverCategoria();
  const definirComissao = useDefinirCategoriaComissao();
  const definirMarca = useDefinirCategoriaMarca();
  const ehDono = useCan('config:write'); // só o dono escolhe a categoria "de comissões"
  const [edit, setEdit] = useState<{ categoria: CategoriaFinanceiraDTO | null } | null>(null);
  const [del, setDel] = useState<CategoriaFinanceiraDTO | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const rows = q.data?.data ?? [];

  const tentar = async (acao: () => Promise<unknown>, fallback: string) => {
    setErro(null);
    try {
      await acao();
    } catch (e) {
      setErro(apiErrorMessage(e, fallback));
    }
  };

  return (
    <Box data-testid="categorias-section">
      <Stack direction="row" alignItems="center" sx={{ mb: 1 }}>
        <Typography variant="subtitle1" fontWeight={900} sx={{ flex: 1 }}>
          Categorias financeiras
        </Typography>
        {props.canConfig ? (
          <Button startIcon={<Add />} variant="contained" size="small" onClick={() => setEdit({ categoria: null })} data-testid="categoria-nova">
            Nova categoria
          </Button>
        ) : null}
      </Stack>
      {q.isError ? <Alert severity="error">{apiErrorMessage(q.error, 'Erro ao carregar categorias.')}</Alert> : null}
      {erro ? <Alert severity="error" onClose={() => setErro(null)} sx={{ mb: 1 }}>{erro}</Alert> : null}
      <Box sx={{ overflowX: 'auto' }} data-testid="categorias-scroll">
        <Table size="small">
          <TableHead>
            <TableRow>
              <TableCell>Título</TableCell>
              <TableCell>Tipo</TableCell>
              <TableCell>Classificação</TableCell>
              <TableCell>Grupo</TableCell>
              <TableCell>Grupo no DRE</TableCell>
              <TableCell>Status</TableCell>
              {props.canConfig ? <TableCell align="right">Ações</TableCell> : null}
            </TableRow>
          </TableHead>
          <TableBody>
            {rows.map((c) => (
              <TableRow key={c.id} data-testid="categoria-row">
                <TableCell>
                  <Box component="span" sx={{ display: 'inline-block', width: 10, height: 10, borderRadius: '50%', bgcolor: c.cor, mr: 1 }} />
                  {c.titulo}
                </TableCell>
                <TableCell>{TIPO[c.tipo]}</TableCell>
                <TableCell>{c.natureza && c.tipoGasto ? `${GASTO[c.tipoGasto]} · ${NATUREZA[c.natureza].toLowerCase()}` : '—'}</TableCell>
                <TableCell>{rows.find((p) => p.id === c.grupoPaiId)?.titulo ?? '—'}</TableCell>
                <TableCell data-testid="categoria-grupo-dre-valor">{c.grupoDre ? GRUPO_DRE_ROTULO[c.grupoDre] : <Chip size="small" color="warning" label="Sem grupo" />}</TableCell>
                <TableCell>
                  {c.ativa ? <Chip size="small" color="success" label="Ativa" /> : <Chip size="small" label="Inativa" />}
                  {c.comissao ? <Chip size="small" color="info" label="Comissões" sx={{ ml: 0.5 }} data-testid="categoria-comissao-chip" /> : null}
                  {c.chaveSistema === 'FORNECEDOR_PECAS' ? <Chip size="small" color="info" label="Compra de peças" sx={{ ml: 0.5 }} data-testid="categoria-fornecedor-chip" /> : null}
                  {c.chaveSistema === 'IMPOSTOS' ? <Chip size="small" color="info" label="Impostos" sx={{ ml: 0.5 }} data-testid="categoria-impostos-chip" /> : null}
                </TableCell>
                {props.canConfig ? (
                  <TableCell align="right" sx={{ minWidth: 220 }}>
                    <Stack direction="row" flexWrap="wrap" justifyContent="flex-end" alignItems="center" useFlexGap spacing={0.5}>
                    {/* Marca é uma só por categoria: com uma marca, só o botão de desmarcar dela; rótulos curtos (o chip ao lado diz qual). */}
                    {ehDono && c.tipo === 'DESPESA' && (!c.chaveSistema || c.chaveSistema === 'COMISSAO_FUNCIONARIO') ? (
                      <Button
                        size="small"
                        aria-label={c.comissao ? 'Desmarcar comissões' : 'Marcar como comissões'}
                        title={c.comissao ? 'Desmarcar comissões' : 'Marcar como categoria de comissões'}
                        onClick={() => tentar(() => definirComissao.mutateAsync({ id: c.id, comissao: !c.comissao }), 'Erro ao definir a categoria de comissões.')}
                        data-testid="categoria-comissao"
                      >
                        {c.comissao ? 'Desmarcar' : 'Comissões'}
                      </Button>
                    ) : null}
                    {ehDono && c.tipo === 'DESPESA'
                      ? (['FORNECEDOR_PECAS', 'IMPOSTOS'] as const)
                          .filter((chave) => !c.chaveSistema || c.chaveSistema === chave)
                          .map((chave) => {
                            const nome = chave === 'FORNECEDOR_PECAS' ? 'compra de peças' : 'impostos';
                            const marcada = c.chaveSistema === chave;
                            return (
                              <Button
                                key={chave}
                                size="small"
                                aria-label={`${marcada ? 'Desmarcar' : 'Marcar como'} ${nome}`}
                                title={`${marcada ? 'Desmarcar' : 'Marcar como'} ${nome}`}
                                onClick={() => tentar(() => definirMarca.mutateAsync({ id: c.id, chave, marcada: !marcada }), 'Erro ao alterar a marcação da categoria.')}
                                data-testid={`categoria-marca-${chave}`}
                              >
                                {marcada ? 'Desmarcar' : chave === 'FORNECEDOR_PECAS' ? 'Peças' : 'Impostos'}
                              </Button>
                            );
                          })
                      : null}
                    <Button size="small" onClick={() => tentar(() => atualizar.mutateAsync({ id: c.id, data: { ativa: !c.ativa } }), 'Erro ao alterar a categoria.')} data-testid="categoria-ativar">
                      {c.ativa ? 'Inativar' : 'Ativar'}
                    </Button>
                    <IconButton size="small" aria-label={`Editar ${c.titulo}`} onClick={() => setEdit({ categoria: c })}>
                      <Edit fontSize="small" />
                    </IconButton>
                    <IconButton size="small" aria-label={`Excluir ${c.titulo}`} onClick={() => setDel(c)} data-testid="categoria-remover">
                      <Delete fontSize="small" />
                    </IconButton>
                    </Stack>
                  </TableCell>
                ) : null}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </Box>
      {edit ? <CategoriaDialog key={edit.categoria?.id ?? 'nova'} categoria={edit.categoria} todas={rows} onClose={() => setEdit(null)} /> : null}
      <ConfirmDialog
        open={Boolean(del)}
        title="Excluir categoria"
        message={`Excluir "${del?.titulo ?? ''}"? Só é possível sem lançamentos.`}
        loading={remover.isPending}
        confirmTestId="categoria-confirmar-exclusao"
        onCancel={() => setDel(null)}
        onConfirm={async () => {
          if (!del) return;
          await tentar(() => remover.mutateAsync(del.id), 'Erro ao excluir a categoria.');
          setDel(null);
        }}
      />
    </Box>
  );
}
