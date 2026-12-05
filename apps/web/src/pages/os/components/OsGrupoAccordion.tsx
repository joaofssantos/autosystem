import { Check, Delete, ExpandMore, ThumbDownOffAlt } from '@mui/icons-material';
import {
  Accordion,
  AccordionDetails,
  AccordionSummary,
  Alert,
  Box,
  Button,
  Chip,
  Divider,
  Stack,
  Typography,
} from '@mui/material';

import type { OsDetalhe, OsGrupoRow, OsItemRow } from '../../../services/os.service.js';
import { useAlternarAprovacaoItem, useDeletarGrupo, useDeletarItem } from '../../../hooks/useOs.js';
import { apiErrorMessage } from '../../../lib/errors.js';

function toNumber(v: string | number | null | undefined) {
  if (typeof v === 'number') return v;
  if (typeof v === 'string') {
    const n = Number(v);
    return Number.isFinite(n) ? n : 0;
  }
  return 0;
}

function ItemRow(props: { osId: string; item: OsItemRow }) {
  const deletarItem = useDeletarItem();
  const alternar = useAlternarAprovacaoItem();
  const isCliente = props.item.fornecidoPeloCliente;
  const aprovado = props.item.aprovado;
  const riscado = aprovado ? 'none' : 'line-through';
  const erro = (alternar.error as { response?: { data?: { error?: { message?: string } } } } | null)?.response?.data?.error
    ?.message;

  return (
    <Box data-testid={`os-item-${props.item.id}`}>
    {deletarItem.isError ? <Alert severity="error">{apiErrorMessage(deletarItem.error, 'Erro ao remover o item.')}</Alert> : null}
    {alternar.isError ? <Alert severity="error">{erro ?? 'Erro ao alterar a aprovação do item.'}</Alert> : null}
    <Stack direction="row" spacing={1.5} alignItems="center" sx={{ py: 1 }}>
      <Box sx={{ flex: 1, color: aprovado ? 'inherit' : 'text.disabled' }}>
        <Stack direction="row" spacing={1} alignItems="center">
          <Typography fontWeight={700} sx={{ fontStyle: isCliente ? 'italic' : 'normal', textDecoration: riscado }}>
            {props.item.descricao}
          </Typography>
          {isCliente ? <Chip size="small" label="Fornecido pelo cliente" variant="outlined" /> : null}
          <Chip size="small" label={props.item.tipo} variant="outlined" />
          {aprovado ? null : <Chip size="small" color="warning" label="Reprovado" />}
        </Stack>
        <Typography variant="caption" color="text.secondary">
          Qtd {toNumber(props.item.quantidade)} · Unit R$ {toNumber(props.item.precoUnitario).toFixed(2)} · Desc {toNumber(props.item.desconto) * 100}%
        </Typography>
      </Box>
      <Typography fontWeight={900} sx={{ textDecoration: riscado, color: aprovado ? 'inherit' : 'text.disabled' }}>
        R$ {toNumber(props.item.total).toFixed(2)}
      </Typography>
      <Button
        size="small"
        color={aprovado ? 'warning' : 'success'}
        variant="outlined"
        startIcon={aprovado ? <ThumbDownOffAlt fontSize="small" /> : <Check fontSize="small" />}
        disabled={alternar.isPending}
        onClick={() => alternar.mutate({ osId: props.osId, itemId: props.item.id, aprovado: !aprovado })}
      >
        {aprovado ? 'Reprovar' : 'Aprovar'}
      </Button>
      <Button
        size="small"
        color="error"
        variant="outlined"
        startIcon={<Delete fontSize="small" />}
        onClick={async () => {
          const ok = window.confirm('Remover item?');
          if (!ok) return;
          deletarItem.mutate({ osId: props.osId, itemId: props.item.id });
        }}
      >
        Remover
      </Button>
    </Stack>
    </Box>
  );
}

function GrupoSection(props: { osId: string; grupo: OsGrupoRow; itens: OsItemRow[] }) {
  const deletarGrupo = useDeletarGrupo();
  const subtotal = toNumber(props.grupo.subtotal);

  return (
    <Accordion defaultExpanded sx={{ borderRadius: 2, '&:before': { display: 'none' } }}>
      <AccordionSummary expandIcon={<ExpandMore />}>
        <Stack direction="row" spacing={1} alignItems="center" sx={{ width: '100%' }}>
          <Typography fontWeight={900} sx={{ flex: 1 }}>
            {props.grupo.nome}
          </Typography>
          <Typography fontWeight={900}>R$ {subtotal.toFixed(2)}</Typography>
          <Button
            size="small"
            color="error"
            variant="outlined"
            onClick={async () => {
              const ok = window.confirm('Remover grupo (e seus itens)?');
              if (!ok) return;
              deletarGrupo.mutate({ osId: props.osId, grupoId: props.grupo.id });
            }}
          >
            Remover
          </Button>
        </Stack>
      </AccordionSummary>
      <AccordionDetails>
        {deletarGrupo.isError ? <Alert severity="error">{apiErrorMessage(deletarGrupo.error, 'Erro ao remover o grupo.')}</Alert> : null}
        {props.itens.length === 0 ? <Alert severity="info">Sem itens neste grupo.</Alert> : null}
        {props.itens.map((i) => (
          <Box key={i.id}>
            <ItemRow osId={props.osId} item={i} />
            <Divider />
          </Box>
        ))}
      </AccordionDetails>
    </Accordion>
  );
}

export function OsGrupoAccordion(props: { os: OsDetalhe }) {
  const grupos = [...props.os.grupos].sort((a, b) => a.ordem - b.ordem);
  const itens = props.os.itens;

  const itensSemGrupo = itens.filter((i) => !i.grupoId);

  return (
    <Stack spacing={2}>
      {itensSemGrupo.length ? (
        <GrupoSection
          osId={props.os.id}
          grupo={{ id: 'sem-grupo', ordemServicoId: props.os.id, nome: 'Itens', ordem: -1, subtotal: itensSemGrupo.reduce((s, i) => s + (i.aprovado ? toNumber(i.total) : 0), 0) }}
          itens={itensSemGrupo}
        />
      ) : null}

      {grupos.map((g) => (
        <GrupoSection key={g.id} osId={props.os.id} grupo={g} itens={itens.filter((i) => i.grupoId === g.id)} />
      ))}
    </Stack>
  );
}

