import {
  Dashboard as DashboardIcon,
  DirectionsCar as PatioIcon,
  Event as AgendaIcon,
  Handyman as ServicosIcon,
  Inventory2 as EstoqueIcon,
  Assessment as RelatoriosIcon,
  ReceiptLong as OsIcon,
  ManageSearch as PesquisaIcon,
  ContactPhone as CrmIcon,
  Settings as SettingsIcon,
  People as ClientesIcon,
  Badge as FuncionariosIcon,
  LocalShipping as FornecedoresIcon,
  RequestQuote as ContasReceberIcon,
  Payments as ContasPagarIcon,
  QueryStats as VisaoIcon,
  PointOfSale as BalcaoIcon,
} from '@mui/icons-material';
import {
  AppBar,
  Avatar,
  Box,
  Divider,
  Drawer,
  IconButton,
  List,
  ListItemButton,
  ListItemIcon,
  ListItemText,
  Stack,
  Toolbar,
  Typography,
} from '@mui/material';
import { SignedIn, SignedOut, UserButton } from '@clerk/clerk-react';
import { useMemo, useState } from 'react';
import { Link, Outlet, useLocation } from 'react-router-dom';

import { useConfiguracao } from './hooks/useConfiguracao.js';
import { NotificacaoBadge } from './components/notificacoes/NotificacaoBadge.js';
import { env, isValidClerkPublishableKey } from './lib/env.js';
import { useCan } from './lib/permissions.js';

const drawerWidth = 260;
const appBarMinHeight = { xs: 64, sm: 72 };

function getTenantLabelFromHost(hostname: string) {
  const subdomain = hostname.split('.')[0] ?? '';
  if (!subdomain || subdomain === 'www' || subdomain === 'app' || subdomain === 'localhost') return 'Oficina';
  return subdomain.replace(/-/g, ' ');
}

type NavItem = {
  label: string;
  to: string;
  icon: JSX.Element;
};

function AppLayout() {
  const location = useLocation();
  const [mobileOpen, setMobileOpen] = useState(false);

  const tenantLabel = useMemo(() => getTenantLabelFromHost(window.location.hostname), []);
  const clerkEnabled = useMemo(() => isValidClerkPublishableKey(env.CLERK_PUBLISHABLE_KEY), []);
  const cfg = useConfiguracao();
  const canFinanceiro = useCan('financeiro:read');
  const oficinaNome = cfg.data?.data.nomeOficina ?? tenantLabel;

  const baseNavItems: NavItem[] = [
    { label: 'Dashboard', to: '/dashboard', icon: <DashboardIcon fontSize="small" /> },
    { label: 'Agenda', to: '/agenda', icon: <AgendaIcon fontSize="small" /> },
    { label: 'Pátio', to: '/patio', icon: <PatioIcon fontSize="small" /> },
    { label: 'Clientes', to: '/clientes', icon: <ClientesIcon fontSize="small" /> },
    { label: 'Veículos', to: '/veiculos', icon: <PatioIcon fontSize="small" /> },
    { label: 'Funcionários', to: '/funcionarios', icon: <FuncionariosIcon fontSize="small" /> },
    { label: 'Fornecedores', to: '/fornecedores', icon: <FornecedoresIcon fontSize="small" /> },
    { label: 'Estoque', to: '/estoque', icon: <EstoqueIcon fontSize="small" /> },
    { label: 'Serviços', to: '/servicos', icon: <ServicosIcon fontSize="small" /> },
    { label: 'Ordens de Serviço', to: '/os', icon: <OsIcon fontSize="small" /> },
    { label: 'Balcão', to: '/balcao', icon: <BalcaoIcon fontSize="small" /> },
    { label: 'Visão financeira', to: '/financeiro/visao', icon: <VisaoIcon fontSize="small" /> },
    { label: 'Contas a receber', to: '/financeiro/contas-receber', icon: <ContasReceberIcon fontSize="small" /> },
    { label: 'Contas a pagar', to: '/financeiro/contas-pagar', icon: <ContasPagarIcon fontSize="small" /> },
    { label: 'Pesquisa Técnica', to: '/pesquisa', icon: <PesquisaIcon fontSize="small" /> },
    { label: 'CRM', to: '/crm', icon: <CrmIcon fontSize="small" /> },
    { label: 'Relatórios', to: '/relatorios', icon: <RelatoriosIcon fontSize="small" /> },
    { label: 'Configurações', to: '/configuracoes', icon: <SettingsIcon fontSize="small" /> },
  ];

  const navItems = canFinanceiro ? baseNavItems : baseNavItems.filter((i) => !i.to.startsWith('/financeiro/'));

  const drawer = (
    <Box sx={{ height: '100%', display: 'flex', flexDirection: 'column' }}>
      <Toolbar sx={{ minHeight: appBarMinHeight }} />
      <Stack spacing={0.5} sx={{ px: 2, py: 2 }}>
        <Typography variant="h6" fontWeight={800}>
          oficina-saas
        </Typography>
        <Typography variant="body2" color="text.secondary">
          {oficinaNome}
        </Typography>
      </Stack>
      <Divider />
      <Box sx={{ p: 1, flex: 1 }}>
        <List disablePadding>
          {navItems.map((item) => {
            const selected = location.pathname === item.to || location.pathname.startsWith(`${item.to}/`);
            return (
              <ListItemButton
                key={item.to}
                component={Link}
                to={item.to}
                selected={selected}
                sx={{ borderRadius: 2, mb: 0.5 }}
                onClick={() => setMobileOpen(false)}
              >
                <ListItemIcon sx={{ minWidth: 36 }}>{item.icon}</ListItemIcon>
                <ListItemText primary={item.label} />
              </ListItemButton>
            );
          })}
        </List>
      </Box>
      <Divider />
      <Box sx={{ p: 2 }}>
        <Typography variant="caption" color="text.secondary">
          v0.1
        </Typography>
      </Box>
    </Box>
  );

  return (
    <Box sx={{ display: 'flex', minHeight: '100vh', bgcolor: 'background.default' }}>
      <AppBar
        position="fixed"
        color="default"
        elevation={0}
        data-testid="topbar"
        sx={{
          borderBottom: (t) => `1px solid ${t.palette.divider}`,
          zIndex: (t) => t.zIndex.drawer + 1,
        }}
      >
        <Toolbar sx={{ minHeight: appBarMinHeight }}>
          <IconButton edge="start" sx={{ display: { xs: 'inline-flex', md: 'none' } }} onClick={() => setMobileOpen(true)}>
            <Box component="span" sx={{ width: 18, height: 2, bgcolor: 'text.primary', display: 'block', borderRadius: 1 }} />
          </IconButton>

          <Box sx={{ flex: 1 }}>
            <Typography variant="subtitle1" fontWeight={700}>
              {oficinaNome}
            </Typography>
            <Typography variant="caption" color="text.secondary">
              {location.pathname}
            </Typography>
          </Box>

          <NotificacaoBadge />
          {clerkEnabled ? (
            <>
              <SignedIn>
                <UserButton afterSignOutUrl="/" />
              </SignedIn>
              <SignedOut>
                <Avatar sx={{ width: 32, height: 32 }}>?</Avatar>
              </SignedOut>
            </>
          ) : (
            <Avatar sx={{ width: 32, height: 32 }}>?</Avatar>
          )}
        </Toolbar>
      </AppBar>

      <Box component="nav" data-testid="sidebar" sx={{ width: { md: drawerWidth }, flexShrink: { md: 0 } }}>
        <Drawer
          variant="temporary"
          open={mobileOpen}
          onClose={() => setMobileOpen(false)}
          ModalProps={{ keepMounted: true }}
          sx={{
            display: { xs: 'block', md: 'none' },
            '& .MuiDrawer-paper': { width: drawerWidth },
          }}
        >
          {drawer}
        </Drawer>
        <Drawer
          variant="permanent"
          sx={{
            display: { xs: 'none', md: 'block' },
            '& .MuiDrawer-paper': { width: drawerWidth, boxSizing: 'border-box' },
          }}
          open
        >
          {drawer}
        </Drawer>
      </Box>

      <Box component="main" sx={{ flex: 1, p: 3 }}>
        <Toolbar sx={{ minHeight: appBarMinHeight }} />
        <Outlet />
      </Box>
    </Box>
  );
}

export { AppLayout };
