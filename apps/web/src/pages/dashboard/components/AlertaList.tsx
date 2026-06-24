import { ErrorOutline, InfoOutlined, WarningAmber } from '@mui/icons-material';
import { Alert, Box, Card, CardContent, List, ListItemButton, ListItemIcon, ListItemText, Typography } from '@mui/material';
import { useMemo } from 'react';
import { Link } from 'react-router-dom';

import type { AlertItem } from '../../../services/dashboard.service.js';

function IconForSeverity(sev: AlertItem['severity']) {
  if (sev === 'error') return <ErrorOutline color="error" />;
  if (sev === 'warning') return <WarningAmber color="warning" />;
  return <InfoOutlined color="info" />;
}

export function AlertaList(props: { data: { estoqueCritico: AlertItem[]; osParada: AlertItem[]; vagaLonga: AlertItem[] } }) {
  const items = useMemo(() => [...props.data.estoqueCritico, ...props.data.osParada, ...props.data.vagaLonga], [props.data]);

  return (
    <Card sx={{ borderRadius: 3 }}>
      <CardContent>
        <Typography variant="subtitle1" fontWeight={900} sx={{ mb: 1 }}>
          Alertas
        </Typography>
        {items.length === 0 ? <Alert severity="success">Nenhum alerta ativo.</Alert> : null}
        <List disablePadding>
          {items.map((a, idx) => (
            <ListItemButton key={idx} component={Link} to={a.link} sx={{ borderRadius: 2, mb: 0.5 }}>
              <ListItemIcon sx={{ minWidth: 36 }}>{IconForSeverity(a.severity)}</ListItemIcon>
              <ListItemText primary={a.descricao} secondary={a.type} />
            </ListItemButton>
          ))}
        </List>
      </CardContent>
    </Card>
  );
}

