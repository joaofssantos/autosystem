import { Alert, Box, Button, Dialog, DialogActions, DialogContent, DialogTitle, Stack, Tab, Tabs, TextField, Typography } from '@mui/material';
import { useMemo, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';

import { useCriarTemplate, useTemplates } from '../../hooks/useChecklist.js';
import { buscarTemplate } from '../../services/checklist.service.js';
import type { ChecklistTemplateInput } from '@oficina/shared';
import { TemplateItemEditor } from './components/TemplateItemEditor.js';

const tipos = ['ENTRADA', 'SAIDA', 'DVI', 'INSPECAO'] as const;

export function TemplatesPage() {
  const [tab, setTab] = useState(0);
  const tipo = tipos[tab];
  const templates = useTemplates({ page: 1, pageSize: 50, tipo });
  const criar = useCriarTemplate();

  const [createOpen, setCreateOpen] = useState(false);
  const [novoNome, setNovoNome] = useState('');

  const [editOpen, setEditOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editing, setEditing] = useState<any>(null);

  const qc = useQueryClient();

  const openEdit = async (id: string) => {
    setEditingId(id);
    const data = await buscarTemplate(id);
    setEditing(data.data);
    setEditOpen(true);
  };

  const rows = templates.data?.data ?? [];

  const submitCreate = async () => {
    const body: ChecklistTemplateInput = { nome: novoNome, tipo } as any;
    await criar.mutateAsync(body);
    setNovoNome('');
    setCreateOpen(false);
  };

  return (
    <Box>
      <Stack direction="row" spacing={1} alignItems="center" sx={{ mb: 1 }}>
        <Typography variant="h5" fontWeight={900} sx={{ flex: 1 }}>
          Templates de Checklist
        </Typography>
        <Button variant="contained" onClick={() => setCreateOpen(true)}>
          Novo template
        </Button>
      </Stack>

      <Tabs value={tab} onChange={(_, v) => setTab(v)}>
        {tipos.map((t) => (
          <Tab key={t} label={t} />
        ))}
      </Tabs>

      {templates.isError ? <Alert severity="error">Erro ao carregar templates.</Alert> : null}

      <Stack spacing={1.5} sx={{ mt: 2 }}>
        {rows.map((t) => (
          <Box
            key={t.id}
            sx={{
              p: 2,
              border: (th) => `1px solid ${th.palette.divider}`,
              borderRadius: 3,
              display: 'flex',
              alignItems: 'center',
              gap: 2,
            }}
          >
            <Box sx={{ flex: 1 }}>
              <Typography fontWeight={900}>{t.nome}</Typography>
              <Typography variant="caption" color="text.secondary">
                Itens: {t._count?.itens ?? '—'}
              </Typography>
            </Box>
            <Button size="small" variant="outlined" onClick={() => void openEdit(t.id)}>
              Editar
            </Button>
          </Box>
        ))}
      </Stack>

      <Dialog open={createOpen} onClose={() => setCreateOpen(false)} fullWidth maxWidth="sm">
        <DialogTitle>Novo template</DialogTitle>
        <DialogContent>
          <Stack spacing={2} sx={{ mt: 1 }}>
            {criar.isError ? <Alert severity="error">Erro ao criar template.</Alert> : null}
            <TextField label="Nome" value={novoNome} onChange={(e) => setNovoNome(e.target.value)} />
            <TextField label="Tipo" value={tipo} disabled />
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setCreateOpen(false)} disabled={criar.isPending}>
            Cancelar
          </Button>
          <Button onClick={() => void submitCreate()} variant="contained" disabled={!novoNome.trim() || criar.isPending}>
            Criar
          </Button>
        </DialogActions>
      </Dialog>

      <Dialog open={editOpen} onClose={() => setEditOpen(false)} fullWidth maxWidth="md">
        <DialogTitle>Editor de template</DialogTitle>
        <DialogContent>
          {editingId && editing ? (
            <Stack spacing={2} sx={{ mt: 1 }}>
              <Typography fontWeight={900}>{editing.nome}</Typography>
              <TemplateItemEditor
                templateId={editingId}
                onAdded={async () => {
                  const d = await buscarTemplate(editingId);
                  setEditing(d.data);
                  await qc.invalidateQueries({ queryKey: ['checklist', 'templates'] });
                }}
              />
              <Stack spacing={1}>
                {(editing.itens ?? []).map((i: any) => (
                  <Box key={i.id} sx={{ p: 1.5, border: (th) => `1px solid ${th.palette.divider}`, borderRadius: 2 }}>
                    <Typography fontWeight={800}>
                      {i.categoria} · {i.descricao}
                    </Typography>
                    <Typography variant="caption" color="text.secondary">
                      {i.tipo} {i.obrigatorio ? '· obrigatório' : ''}
                    </Typography>
                  </Box>
                ))}
              </Stack>
            </Stack>
          ) : (
            <Alert severity="info">Carregando...</Alert>
          )}
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setEditOpen(false)}>Fechar</Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
}

