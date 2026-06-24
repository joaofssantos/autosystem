import { ArrowBack, Edit } from '@mui/icons-material';
import { Alert, Box, Button, Divider, Stack, Typography } from '@mui/material';
import { Link, useNavigate, useParams } from 'react-router-dom';

import { useComissoesFuncionario, useFuncionario } from '../../hooks/useFuncionarios.js';

export function FuncionarioDetalhePage() {
  const nav = useNavigate();
  const params = useParams();
  const id = params.id as string | undefined;

  const q = useFuncionario(id);
  const mes = new Date().toISOString().slice(0, 7);
  const comissoes = useComissoesFuncionario(id, mes);

  if (!id) return <Alert severity="error">Funcionário inválido.</Alert>;
  if (q.isLoading) return <Alert severity="info">Carregando...</Alert>;
  if (q.isError || !q.data) return <Alert severity="error">Funcionário não encontrado.</Alert>;

  const f: any = q.data.data;

  return (
    <Box sx={{ maxWidth: 980 }}>
      <Stack direction="row" spacing={1} alignItems="center" sx={{ mb: 2 }}>
        <Button startIcon={<ArrowBack />} onClick={() => nav('/funcionarios')}>
          Voltar
        </Button>
        <Typography variant="h5" fontWeight={900} sx={{ flex: 1 }}>
          {f.nome}
        </Typography>
        <Button startIcon={<Edit />} component={Link} to={`/funcionarios/${id}/editar`} variant="outlined">
          Editar
        </Button>
      </Stack>

      <Stack spacing={0.5}>
        <Typography variant="body2" color="text.secondary">
          Especialidades: {(f.especialidades ?? []).join(', ') || '—'}
        </Typography>
        <Typography variant="body2" color="text.secondary">
          Valor hora: {f.valorHora ? `R$ ${f.valorHora}` : '—'}
        </Typography>
      </Stack>

      <Divider sx={{ my: 2 }} />

      <Typography variant="subtitle1" fontWeight={800} sx={{ mb: 1 }}>
        Comissões do mês ({mes})
      </Typography>
      {comissoes.isLoading ? <Alert severity="info">Carregando comissões...</Alert> : null}
      {comissoes.isError ? <Alert severity="warning">Não foi possível carregar comissões.</Alert> : null}
      {comissoes.data?.data ? (
        <pre style={{ margin: 0, whiteSpace: 'pre-wrap' }}>{JSON.stringify(comissoes.data.data, null, 2)}</pre>
      ) : null}
    </Box>
  );
}

