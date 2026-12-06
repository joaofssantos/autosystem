import { Add, Delete, Edit } from '@mui/icons-material';
import { Alert, Box, Button, Chip, IconButton, Stack, TextField, Typography } from '@mui/material';
import { DataGrid, type GridColDef, type GridRenderCellParams } from '@mui/x-data-grid';
import { useMemo, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';

import { ConfirmDialog } from '../../components/ConfirmDialog.js';
import { useDeletarFuncionario, useFuncionarios } from '../../hooks/useFuncionarios.js';
import { ExcluidosButton } from '../../components/ExcluidosButton.js';

type Row = {
  id: string;
  nome: string;
  especialidades: string[];
  valorHora?: string | number | null;
  tipoComissao: 'PERCENTUAL' | 'VALOR_FIXO';
  percentualComissao?: string | number | null;
  ativo: boolean;
};

export function FuncionariosPage() {
  const nav = useNavigate();
  const [page, setPage] = useState(0);
  const [pageSize, setPageSize] = useState(20);
  const [especialidade, setEspecialidade] = useState('');
  const [ativo, setAtivo] = useState<'all' | 'true' | 'false'>('all');

  const q = useFuncionarios({
    page: page + 1,
    pageSize,
    especialidade: especialidade.trim() || undefined,
    ativo: ativo === 'all' ? undefined : ativo === 'true',
  });
  const del = useDeletarFuncionario();
  const [confirmId, setConfirmId] = useState<string | null>(null);

  const cols = useMemo<GridColDef<Row>[]>(
    () => [
      { field: 'nome', headerName: 'Nome', flex: 1, minWidth: 220 },
      {
        field: 'especialidades',
        headerName: 'Especialidades',
        flex: 1,
        minWidth: 240,
        renderCell: (p: GridRenderCellParams<Row>) => (
          <Stack direction="row" spacing={0.5} flexWrap="wrap">
            {(p.row.especialidades ?? []).slice(0, 4).map((e) => (
              <Chip key={e} size="small" label={e} />
            ))}
          </Stack>
        ),
      },
      { field: 'valorHora', headerName: 'Valor/Hora', width: 120, renderCell: (p) => (p.row.valorHora ? `R$ ${p.row.valorHora}` : '—') },
      {
        field: 'ativo',
        headerName: 'Ativo',
        width: 90,
        renderCell: (p) => <Chip size="small" label={p.row.ativo ? 'Sim' : 'Não'} color={p.row.ativo ? 'success' : 'default'} />,
      },
      {
        field: 'acoes',
        headerName: 'Ações',
        width: 140,
        sortable: false,
        renderCell: (p: GridRenderCellParams<Row>) => (
          <Stack direction="row" spacing={0.5}>
            <IconButton
              size="small"
              component={Link}
              to={`/funcionarios/${p.row.id}/editar`}
              onClick={(e) => e.stopPropagation()}
            >
              <Edit fontSize="small" />
            </IconButton>
            <IconButton
              aria-label="Excluir"
              size="small"
              color="error"
              onClick={(e) => {
                e.stopPropagation();
                setConfirmId(p.row.id);
              }}
            >
              <Delete fontSize="small" />
            </IconButton>
          </Stack>
        ),
      },
    ],
    [],
  );

  const rows = (q.data?.data ?? []) as Row[];
  const meta = q.data?.meta ?? { total: 0, page: 1, pageSize, totalPages: 1 };

  return (
    <Box>
      <Stack direction={{ xs: 'column', md: 'row' }} spacing={2} alignItems={{ md: 'center' }} sx={{ mb: 2 }}>
        <Typography variant="h5" fontWeight={900} sx={{ flex: 1 }}>
          Funcionários
        </Typography>
        <Stack direction="row" spacing={1}>
          <ExcluidosButton recurso="funcionarios" rotulo="Funcionários" rota="/api/v1/funcionarios" colunas={[{ titulo: 'Nome', valor: (l) => String(l.nome ?? '') }, { titulo: 'Documento', valor: (l) => String(l.documento ?? '') }]} />
          <TextField size="small" label="Especialidade" value={especialidade} onChange={(e) => setEspecialidade(e.target.value)} />
          <TextField
            size="small"
            select
            SelectProps={{ native: true }}
            label="Ativo"
            value={ativo}
            onChange={(e) => setAtivo(e.target.value as 'all' | 'true' | 'false')}
            sx={{ width: 120 }}
          >
            <option value="all">Todos</option>
            <option value="true">Ativos</option>
            <option value="false">Inativos</option>
          </TextField>
          <Button
            data-testid="btn-novo-funcionario"
            startIcon={<Add />}
            variant="contained"
            component={Link}
            to="/funcionarios/novo"
          >
            Novo Funcionário
          </Button>
        </Stack>
      </Stack>

      {q.isError ? <Alert severity="error">Erro ao carregar funcionários.</Alert> : null}

      <Box sx={{ height: 640 }}>
        <DataGrid
          rows={rows}
          columns={cols}
          loading={q.isLoading}
          rowCount={meta.total}
          onRowClick={(p) => nav(`/funcionarios/${p.row.id}`)}
          paginationMode="server"
          paginationModel={{ page, pageSize }}
          onPaginationModelChange={(m) => {
            setPage(m.page);
            setPageSize(m.pageSize);
          }}
          pageSizeOptions={[10, 20, 50]}
          disableRowSelectionOnClick
        />
      </Box>

      <ConfirmDialog
        open={Boolean(confirmId)}
        title="Remover funcionário"
        message="Esta ação é um soft delete. O funcionário não aparecerá mais nas listagens."
        loading={del.isPending}
        onCancel={() => setConfirmId(null)}
        onConfirm={async () => {
          if (!confirmId) return;
          try {
            await del.mutateAsync(confirmId);
          } catch {}
          setConfirmId(null);
        }}
      />
    </Box>
  );
}
