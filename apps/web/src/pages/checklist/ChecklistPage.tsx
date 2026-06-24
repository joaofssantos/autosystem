import { Alert, Box, Button, Chip, Dialog, DialogActions, DialogContent, DialogTitle, Divider, Stack, TextField, Typography } from '@mui/material';
import { useMemo, useState } from 'react';
import { useParams } from 'react-router-dom';

import { useAssinarChecklist, useChecklist, useConcluirChecklist, useGerarDviToken, useIniciarChecklist, useSalvarRespostas, useTemplates } from '../../hooks/useChecklist.js';
import { ChecklistProgress } from './components/ChecklistProgress.js';
import { SemaforoInput, type SemaforoValue } from './components/SemaforoInput.js';
import { FotoUploader } from './components/FotoUploader.js';
import { AssinaturaCanvas } from './components/AssinaturaCanvas.js';
import { respostaToInput } from '../../services/checklist.service.js';

function keyOf(categoria: string, descricao: string) {
  return `${categoria}::${descricao}`;
}

export function ChecklistPage() {
  const params = useParams();
  const osId = params.osId as string | undefined;
  const checklistQuery = useChecklist(osId);

  const iniciar = useIniciarChecklist();
  const salvar = useSalvarRespostas();
  const concluir = useConcluirChecklist();
  const assinar = useAssinarChecklist();
  const gerarToken = useGerarDviToken();

  const [startOpen, setStartOpen] = useState(false);
  const [templateId, setTemplateId] = useState('');
  const [tipo, setTipo] = useState<'ENTRADA' | 'SAIDA' | 'DVI' | 'INSPECAO'>('ENTRADA');

  const templates = useTemplates({ page: 1, pageSize: 50, tipo, ativo: true });

  const [assinaturaOpen, setAssinaturaOpen] = useState(false);

  if (!osId) return <Alert severity="error">OS inválida.</Alert>;
  if (checklistQuery.isLoading) return <Alert severity="info">Carregando...</Alert>;
  if (checklistQuery.isError) return <Alert severity="error">Erro ao carregar checklist.</Alert>;

  const checklist = checklistQuery.data?.data ?? null;

  if (!checklist) {
    return (
      <Box>
        <Typography variant="h5" fontWeight={900} sx={{ mb: 1 }}>
          Checklist
        </Typography>
        <Alert severity="info" sx={{ mb: 2 }}>
          Nenhum checklist iniciado para esta OS.
        </Alert>
        <Button variant="contained" onClick={() => setStartOpen(true)}>
          Iniciar checklist
        </Button>

        <Dialog open={startOpen} onClose={() => setStartOpen(false)} fullWidth maxWidth="sm">
          <DialogTitle>Iniciar checklist</DialogTitle>
          <DialogContent>
            <Stack spacing={2} sx={{ mt: 1 }}>
              {iniciar.isError ? <Alert severity="error">Erro ao iniciar checklist.</Alert> : null}
              <TextField label="Tipo" select SelectProps={{ native: true }} value={tipo} onChange={(e) => setTipo(e.target.value as any)}>
                <option value="ENTRADA">ENTRADA</option>
                <option value="SAIDA">SAIDA</option>
                <option value="DVI">DVI</option>
                <option value="INSPECAO">INSPECAO</option>
              </TextField>
              <TextField
                label="Template"
                select
                SelectProps={{ native: true }}
                value={templateId}
                onChange={(e) => setTemplateId(e.target.value)}
              >
                <option value="" disabled>
                  Selecione...
                </option>
                {(templates.data?.data ?? []).map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.nome}
                  </option>
                ))}
              </TextField>
            </Stack>
          </DialogContent>
          <DialogActions>
            <Button onClick={() => setStartOpen(false)} disabled={iniciar.isPending}>
              Cancelar
            </Button>
            <Button
              variant="contained"
              onClick={async () => {
                if (!templateId) return;
                await iniciar.mutateAsync({ osId, data: { templateId, tipo } });
                setStartOpen(false);
              }}
              disabled={!templateId || iniciar.isPending}
            >
              Iniciar
            </Button>
          </DialogActions>
        </Dialog>
      </Box>
    );
  }

  const itens = checklist.template.itens ?? [];
  const respostasMap = new Map(checklist.respostas.map((r) => [keyOf(r.categoria, r.itemDescricao), r]));

  const obrigatorios = itens.filter((i) => i.obrigatorio);
  const done = obrigatorios.filter((i) => respostasMap.has(keyOf(i.categoria, i.descricao))).length;
  const canConclude = done === obrigatorios.length;

  const grouped = useMemo(() => {
    const m = new Map<string, typeof itens>();
    for (const i of itens) m.set(i.categoria, [...(m.get(i.categoria) ?? []), i]);
    return [...m.entries()];
  }, [itens]);

  const updateResposta = async (categoria: string, descricao: string, patch: Partial<{ status: SemaforoValue; valor: string; observacao: string; fotos: string[] }>) => {
    const existing = respostasMap.get(keyOf(categoria, descricao));
    const base = existing ? respostaToInput(existing as any) : { categoria, itemDescricao: descricao, fotos: [] };
    const payload = {
      ...base,
      status: patch.status ?? (base as any).status,
      valor: patch.valor ?? base.valor,
      observacao: patch.observacao ?? base.observacao,
      fotos: patch.fotos ?? base.fotos,
    };
    await salvar.mutateAsync({ osId, checklistId: checklist.id, data: { respostas: [payload as any] } });
  };

  return (
    <Box>
      <Stack direction={{ xs: 'column', md: 'row' }} spacing={2} alignItems={{ md: 'center' }} sx={{ mb: 2 }}>
        <Box sx={{ flex: 1 }}>
          <Typography variant="h5" fontWeight={900}>
            Checklist · {checklist.tipo}
          </Typography>
          <Typography variant="caption" color="text.secondary">
            OS: {checklist.ordemServicoId}
          </Typography>
        </Box>
        <Stack direction="row" spacing={1} alignItems="center">
          {checklist.assinaturaUrl ? <Chip size="small" label="Assinado" color="success" /> : <Chip size="small" label="Sem assinatura" variant="outlined" />}
          <Button variant="outlined" onClick={() => setAssinaturaOpen(true)}>
            Assinar
          </Button>
          <Button
            variant="contained"
            disabled={!canConclude || concluir.isPending}
            onClick={() => void concluir.mutateAsync({ osId, checklistId: checklist.id })}
          >
            Concluir
          </Button>
        </Stack>
      </Stack>

      <ChecklistProgress done={done} total={obrigatorios.length} />

      <Stack spacing={2} sx={{ mt: 2 }}>
        {grouped.map(([categoria, itensCat]) => (
          <Box key={categoria} sx={{ p: 2, border: (t) => `1px solid ${t.palette.divider}`, borderRadius: 3 }}>
            <Typography fontWeight={900} sx={{ mb: 1 }}>
              {categoria}
            </Typography>
            <Stack spacing={2}>
              {itensCat.map((item) => {
                const existing = respostasMap.get(keyOf(item.categoria, item.descricao));
                const status = (existing?.status as any) ?? null;
                const valor = existing?.valor ?? '';
                const fotos = existing?.fotos ?? [];
                return (
                  <Box key={item.id}>
                    <Stack direction={{ xs: 'column', md: 'row' }} spacing={2} alignItems={{ md: 'center' }}>
                      <Box sx={{ flex: 1 }}>
                        <Typography fontWeight={800}>
                          {item.descricao} {item.obrigatorio ? <Typography component="span" color="error">*</Typography> : null}
                        </Typography>
                        <Typography variant="caption" color="text.secondary">
                          {item.tipo}
                        </Typography>
                      </Box>

                      {item.tipo === 'SEMAFORO' ? (
                        <SemaforoInput value={status} onChange={(v) => void updateResposta(item.categoria, item.descricao, { status: v })} />
                      ) : null}

                      {item.tipo === 'TEXTO' || item.tipo === 'NUMERO' ? (
                        <TextField
                          size="small"
                          label={item.tipo === 'NUMERO' ? 'Valor numérico' : 'Texto'}
                          value={valor ?? ''}
                          onChange={(e) => void updateResposta(item.categoria, item.descricao, { valor: e.target.value })}
                          sx={{ minWidth: 220 }}
                        />
                      ) : null}

                      {item.tipo === 'FOTO' ? (
                        <Box sx={{ minWidth: 340 }}>
                          <FotoUploader value={fotos} onChange={(urls) => void updateResposta(item.categoria, item.descricao, { fotos: urls })} />
                        </Box>
                      ) : null}
                    </Stack>
                    <Divider sx={{ mt: 2 }} />
                  </Box>
                );
              })}
            </Stack>
          </Box>
        ))}
      </Stack>

      <Box sx={{ mt: 3 }}>
        <Button
          variant="outlined"
          onClick={async () => {
            const res = await gerarToken.mutateAsync({ osId, checklistId: checklist.id });
            window.alert(`Token: ${res.data.token}\\nExpira: ${res.data.expiresAt}`);
          }}
        >
          Gerar token DVI
        </Button>
      </Box>

      <Dialog open={assinaturaOpen} onClose={() => setAssinaturaOpen(false)} fullWidth maxWidth="sm">
        <DialogTitle>Assinatura</DialogTitle>
        <DialogContent>
          <AssinaturaCanvas
            onChange={async (base64) => {
              await assinar.mutateAsync({ osId, checklistId: checklist.id, assinaturaBase64: base64 });
              setAssinaturaOpen(false);
            }}
          />
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setAssinaturaOpen(false)}>Fechar</Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
}

