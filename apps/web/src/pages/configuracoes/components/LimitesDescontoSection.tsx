import { Alert, Button, Stack, TextField, Typography } from '@mui/material';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import type { LimitesDesconto } from '@oficina/shared';

import { useAtualizarConfig, useConfiguracao } from '../../../hooks/useConfiguracao.js';
import { apiErrorMessage } from '../../../lib/errors.js';
import { listarUsuarios, salvarLimitesUsuario } from '../../../services/limites.service.js';

type Valor = string | number | null | undefined;

const texto = (v: Valor) => (v == null ? '' : String(Number(v)));
const numero = (v: string) => (v.trim() === '' ? null : Number(v.replace(',', '.')));

function LinhaLimite(props: {
  testId: string;
  titulo: string;
  pecas: Valor;
  servicos: Valor;
  salvar: (body: LimitesDesconto) => Promise<unknown>;
}) {
  const [pecas, setPecas] = useState(texto(props.pecas));
  const [servicos, setServicos] = useState(texto(props.servicos));
  const salvar = useMutation({ mutationFn: props.salvar });
  const campo = (label: string, valor: string, set: (v: string) => void) => (
    <TextField
      size="small"
      type="number"
      label={label}
      value={valor}
      onChange={(e) => {
        salvar.reset();
        set(e.target.value);
      }}
      inputProps={{ min: 0, max: 100, step: '0.01' }}
      sx={{ width: 150 }}
    />
  );

  return (
    <Stack spacing={1} data-testid={props.testId}>
      <Stack direction={{ xs: 'column', md: 'row' }} spacing={2} alignItems={{ md: 'center' }}>
        <Typography sx={{ flex: 1 }}>{props.titulo}</Typography>
        {campo('Peças (%)', pecas, setPecas)}
        {campo('Serviços (%)', servicos, setServicos)}
        <Button
          variant="outlined"
          disabled={salvar.isPending}
          onClick={() => salvar.mutate({ limiteDescontoPecas: numero(pecas), limiteDescontoServicos: numero(servicos) })}
        >
          Salvar limite
        </Button>
      </Stack>
      {salvar.isError ? <Alert severity="error">{apiErrorMessage(salvar.error, 'Erro ao salvar o limite.')}</Alert> : null}
      {salvar.isSuccess ? <Alert severity="success">Limite salvo.</Alert> : null}
    </Stack>
  );
}

/** Só o dono: teto de desconto da oficina e de cada usuário. Vazio = sem limite. */
export function LimitesDescontoSection() {
  const config = useConfiguracao();
  const salvarConfig = useAtualizarConfig();
  const qc = useQueryClient();
  const usuarios = useQuery({ queryKey: ['usuarios'], queryFn: listarUsuarios });
  const c = config.data?.data;
  // O dono não é limitado, então não aparece na lista.
  const limitaveis = (usuarios.data?.data ?? []).filter((u) => u.role !== 'OWNER');

  return (
    <Stack spacing={2}>
      <Typography fontWeight={900}>Limites de desconto</Typography>
      <Typography variant="body2" color="text.secondary">
        Em %. Vale o menor entre oficina, usuário e cliente; campo vazio não limita. O dono não é limitado.
      </Typography>
      {c ? (
        <LinhaLimite
          testId="limite-oficina"
          titulo="Oficina"
          pecas={c.limiteDescontoPecas}
          servicos={c.limiteDescontoServicos}
          salvar={(body) => salvarConfig.mutateAsync(body)}
        />
      ) : null}
      {usuarios.isError ? <Alert severity="error">Erro ao carregar os usuários.</Alert> : null}
      {usuarios.isSuccess && !limitaveis.length ? (
        <Alert severity="info">Nenhum usuário cadastrado além do dono.</Alert>
      ) : null}
      {limitaveis.map((u) => (
        <LinhaLimite
          key={u.id}
          testId={`limite-usuario-${u.id}`}
          // Endereço interno de quem entrou sem e-mail no token não é mostrado.
          titulo={u.email.endsWith('@sem-email.invalid') ? u.nome : `${u.nome} (${u.email})`}
          pecas={u.limiteDescontoPecas}
          servicos={u.limiteDescontoServicos}
          salvar={async (body) => {
            await salvarLimitesUsuario(u.id, body);
            await qc.invalidateQueries({ queryKey: ['usuarios'] });
          }}
        />
      ))}
    </Stack>
  );
}
