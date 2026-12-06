import { Check, Delete, ExpandMore, ThumbDownOffAlt } from '@mui/icons-material';
import { useState } from 'react';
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
import { useCan } from '../../../lib/permissions.js';
import { useAlternarAprovacaoItem, useDeletarGrupo, useDeletarItem } from '../../../hooks/useOs.js';
import { apiErrorMessage } from '../../../lib/errors.js';
import { formatBRLCusto } from '../../../lib/money.js';
import { InformarCustoDialog } from './InformarCustoDialog.js';

function toNumber(v: string | number | null | undefined) {
  if (typeof v === 'number') return v;
  if (typeof v === 'string') {
    const n = Number(v);
    return Number.isFinite(n) ? n : 0;
  }
  return 0;
}

function ItemRow(props: { osId: string; osStatus: string; item: OsItemRow }) {
  const [informandoCusto, setInformandoCusto] = useState(false);
  const podeVerCusto = useCan('custo:ver');
  const deletarItem = useDeletarItem();
  const alternar = useAlternarAprovacaoItem();
  const isCliente = props.item.fornecidoPeloCliente;
  const aprovado = props.item.aprovado;
  const riscado = aprovado ? 'none' : 'line-through';
  const erro = (alternar.error as { response?: { data?: { error?: { message?: string } } } } | null)?.response?.data?.error
    ?.message;

  // Custo pode ser informado/corrigido em qualquer status (menos OS cancelada) por quem vê custo.
  const podeInformarCusto = podeVerCusto && props.item.origem === 'COMPRA_OS' && props.osStatus !== 'CANCELADA';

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
          {props.item.origem === 'ESTOQUE' ? (
            <Chip size="small" label="Do estoque" variant="outlined" data-testid="item-origem" />
          ) : null}
          {props.item.origem === 'COMPRA_OS' ? (
            <Chip
              size="small"
              color="info"
              variant="outlined"
              data-testid="item-origem"
              label={props.item.fornecedor ? `Comprada para esta OS · ${props.item.fornecedor.nome}` : 'Comprada para esta OS'}
            />
          ) : null}
          {podeVerCusto && props.item.origem === 'COMPRA_OS' && props.item.custoUnitario === null ? (
            <Chip size="small" color="warning" label="Custo pendente" data-testid="item-custo-pendente" />
          ) : null}
          <Chip size="small" label={props.item.tipo} variant="outlined" />
          {aprovado ? null : <Chip size="small" color="warning" label="Reprovado" />}
        </Stack>
        <Typography variant="caption" color="text.secondary">
          Qtd {toNumber(props.item.quantidade)} · Unit R$ {toNumber(props.item.precoUnitario).toFixed(2)} · Desc {toNumber(props.item.desconto) * 100}%
          {podeVerCusto && props.item.origem === 'COMPRA_OS' && props.item.custoUnitario != null
            ? ` · Custo ${formatBRLCusto(toNumber(props.item.custoUnitario))}`
            : ''}
        </Typography>
      </Box>
      <Typography fontWeight={900} sx={{ textDecoration: riscado, color: aprovado ? 'inherit' : 'text.disabled' }}>
        R$ {toNumber(props.item.total).toFixed(2)}
      </Typography>
      {podeInformarCusto ? (
        <Button size="small" variant="outlined" data-testid="item-informar-custo" onClick={() => setInformandoCusto(true)}>
          Informar custo
        </Button>
      ) : null}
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
    {podeInformarCusto ? (
      <InformarCustoDialog open={informandoCusto} onClose={() => setInformandoCusto(false)} osId={props.osId} item={props.item} />
    ) : null}
    </Box>
  );
}

function GrupoSection(props: { osId: string; osStatus: string; grupo: OsGrupoRow; itens: OsItemRow[] }) {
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
            <ItemRow osId={props.osId} osStatus={props.osStatus} item={i} />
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
  // W3-A: só quem vê custo recebe o campo; nulo = a peça comprada ainda está sem custo (CMV conta 0).
  const podeVerCusto = useCan('custo:ver');
  const custoPendente = podeVerCusto ? itens.filter((i) => i.origem === 'COMPRA_OS' && i.custoUnitario === null).length : 0;

  return (
    <Stack spacing={2}>
      {custoPendente > 0 ? (
        <Alert severity="warning" data-testid="aviso-custo-pendente">
          Custo da peça comprada pendente em {custoPendente} item(ns): até informar o custo, o CMV conta R$ 0,00 para eles.
        </Alert>
      ) : null}
      {itensSemGrupo.length ? (
        <GrupoSection
          osId={props.os.id}
          osStatus={props.os.status}
          grupo={{ id: 'sem-grupo', ordemServicoId: props.os.id, nome: 'Itens', ordem: -1, subtotal: itensSemGrupo.reduce((s, i) => s + (i.aprovado ? toNumber(i.total) : 0), 0) }}
          itens={itensSemGrupo}
        />
      ) : null}

      {grupos.map((g) => (
        <GrupoSection key={g.id} osId={props.os.id} osStatus={props.os.status} grupo={g} itens={itens.filter((i) => i.grupoId === g.id)} />
      ))}
    </Stack>
  );
}

