import { lazy, Suspense } from 'react';
import { createBrowserRouter } from 'react-router-dom';
import { Box, CircularProgress } from '@mui/material';

import { AppLayout } from './App.js';

function Loader() {
  return (
    <Box sx={{ p: 3, display: 'grid', placeItems: 'center' }}>
      <CircularProgress />
    </Box>
  );
}

function lazyPage<T extends { default: React.ComponentType<any> }>(factory: () => Promise<T>) {
  const Comp = lazy(factory);
  return (
    <Suspense fallback={<Loader />}>
      <Comp />
    </Suspense>
  );
}

export const router = createBrowserRouter([
  {
    path: '/portal',
    children: [
      { index: true, element: lazyPage(() => import('./pages/portal/PortalLoginPage.js').then((m) => ({ default: m.PortalLoginPage }))) },
      { path: 'os', element: lazyPage(() => import('./pages/portal/PortalOsListPage.js').then((m) => ({ default: m.PortalOsListPage }))) },
      { path: 'os/:id', element: lazyPage(() => import('./pages/portal/PortalOsPage.js').then((m) => ({ default: m.PortalOsPage }))) },
    ],
  },
  {
    path: '/dvi/:token',
    element: lazyPage(() => import('./pages/dvi/DviPublicPage.js').then((m) => ({ default: m.DviPublicPage }))),
  },
  {
    path: '/',
    element: <AppLayout />,
    children: [
      { index: true, element: lazyPage(() => import('./pages/dashboard/DashboardPage.js').then((m) => ({ default: m.DashboardPage }))) },
      { path: 'dashboard', element: lazyPage(() => import('./pages/dashboard/DashboardPage.js').then((m) => ({ default: m.DashboardPage }))) },
      { path: 'agenda', element: lazyPage(() => import('./pages/agenda/AgendaPage.js').then((m) => ({ default: m.AgendaPage }))) },
      { path: 'patio', element: lazyPage(() => import('./pages/patio/PatioPage.js').then((m) => ({ default: m.PatioPage }))) },
      { path: 'clientes', element: lazyPage(() => import('./pages/clientes/ClientesPage.js').then((m) => ({ default: m.ClientesPage }))) },
      { path: 'clientes/novo', element: lazyPage(() => import('./pages/clientes/ClienteFormPage.js').then((m) => ({ default: m.ClienteFormPage }))) },
      { path: 'clientes/:id', element: lazyPage(() => import('./pages/clientes/ClienteDetalhePage.js').then((m) => ({ default: m.ClienteDetalhePage }))) },
      { path: 'clientes/:id/editar', element: lazyPage(() => import('./pages/clientes/ClienteFormPage.js').then((m) => ({ default: m.ClienteFormPage }))) },
      { path: 'veiculos', element: lazyPage(() => import('./pages/veiculos/VeiculosPage.js').then((m) => ({ default: m.VeiculosPage }))) },
      { path: 'veiculos/novo', element: lazyPage(() => import('./pages/veiculos/VeiculoFormPage.js').then((m) => ({ default: m.VeiculoFormPage }))) },
      { path: 'veiculos/:id', element: lazyPage(() => import('./pages/veiculos/VeiculoDetalhePage.js').then((m) => ({ default: m.VeiculoDetalhePage }))) },
      { path: 'veiculos/:id/editar', element: lazyPage(() => import('./pages/veiculos/VeiculoFormPage.js').then((m) => ({ default: m.VeiculoFormPage }))) },
      { path: 'funcionarios', element: lazyPage(() => import('./pages/funcionarios/FuncionariosPage.js').then((m) => ({ default: m.FuncionariosPage }))) },
      { path: 'funcionarios/novo', element: lazyPage(() => import('./pages/funcionarios/FuncionarioFormPage.js').then((m) => ({ default: m.FuncionarioFormPage }))) },
      { path: 'funcionarios/:id', element: lazyPage(() => import('./pages/funcionarios/FuncionarioDetalhePage.js').then((m) => ({ default: m.FuncionarioDetalhePage }))) },
      { path: 'funcionarios/:id/editar', element: lazyPage(() => import('./pages/funcionarios/FuncionarioFormPage.js').then((m) => ({ default: m.FuncionarioFormPage }))) },
      { path: 'fornecedores', element: lazyPage(() => import('./pages/fornecedores/FornecedoresPage.js').then((m) => ({ default: m.FornecedoresPage }))) },
      { path: 'fornecedores/novo', element: lazyPage(() => import('./pages/fornecedores/FornecedorFormPage.js').then((m) => ({ default: m.FornecedorFormPage }))) },
      { path: 'fornecedores/:id/editar', element: lazyPage(() => import('./pages/fornecedores/FornecedorFormPage.js').then((m) => ({ default: m.FornecedorFormPage }))) },
      { path: 'estoque', element: lazyPage(() => import('./pages/estoque/EstoquePage.js').then((m) => ({ default: m.EstoquePage }))) },
      { path: 'balcao', element: lazyPage(() => import('./pages/balcao/BalcaoListPage.js').then((m) => ({ default: m.BalcaoListPage }))) },
      { path: 'balcao/:id', element: lazyPage(() => import('./pages/balcao/VendaPage.js').then((m) => ({ default: m.VendaPage }))) },
      { path: 'servicos', element: lazyPage(() => import('./pages/servicos/ServicosPage.js').then((m) => ({ default: m.ServicosPage }))) },
      {
        path: 'os',
        children: [
          { index: true, element: lazyPage(() => import('./pages/os/OsListPage.js').then((m) => ({ default: m.OsListPage }))) },
          { path: 'nova', element: lazyPage(() => import('./pages/os/OsNovaPage.js').then((m) => ({ default: m.OsNovaPage }))) },
          { path: ':id', element: lazyPage(() => import('./pages/os/OsDetalhePage.js').then((m) => ({ default: m.OsDetalhePage }))) },
          { path: ':osId/contrato', element: lazyPage(() => import('./pages/contrato/ContratoPage.js').then((m) => ({ default: m.ContratoPage }))) },
          { path: ':osId/checklist', element: lazyPage(() => import('./pages/checklist/ChecklistPage.js').then((m) => ({ default: m.ChecklistPage }))) },
          { path: ':osId/diagnostico', element: lazyPage(() => import('./pages/diagnostico/DiagnosticoPage.js').then((m) => ({ default: m.DiagnosticoPage }))) },
        ],
      },
      { path: 'checklist/templates', element: lazyPage(() => import('./pages/checklist/TemplatesPage.js').then((m) => ({ default: m.TemplatesPage }))) },
      { path: 'pesquisa', element: lazyPage(() => import('./pages/pesquisa/PesquisaPage.js').then((m) => ({ default: m.PesquisaPage }))) },
      { path: 'crm', element: lazyPage(() => import('./pages/crm/CrmHubPage.js').then((m) => ({ default: m.CrmHubPage }))) },
      { path: 'crm/clientes', element: lazyPage(() => import('./pages/crm/CrmClientesPage.js').then((m) => ({ default: m.CrmClientesPage }))) },
      { path: 'crm/interacoes', element: lazyPage(() => import('./pages/crm/CrmInteracoesPage.js').then((m) => ({ default: m.CrmInteracoesPage }))) },
      { path: 'crm/preventivas', element: lazyPage(() => import('./pages/crm/CrmPreventivasPage.js').then((m) => ({ default: m.CrmPreventivasPage }))) },
      { path: 'crm/inadimplentes', element: lazyPage(() => import('./pages/crm/CrmInadimplentesPage.js').then((m) => ({ default: m.CrmInadimplentesPage }))) },
      { path: 'financeiro/visao', element: lazyPage(() => import('./pages/financeiro/VisaoPage.js').then((m) => ({ default: m.VisaoPage }))) },
      { path: 'financeiro/contas-receber', element: lazyPage(() => import('./pages/financeiro/ContasReceberPage.js').then((m) => ({ default: m.ContasReceberPage }))) },
      { path: 'financeiro/contas-pagar', element: lazyPage(() => import('./pages/financeiro/ContasPagarPage.js').then((m) => ({ default: m.ContasPagarPage }))) },
      { path: 'crm/config', element: lazyPage(() => import('./pages/crm/CrmConfigPage.js').then((m) => ({ default: m.CrmConfigPage }))) },
      { path: 'relatorios', element: lazyPage(() => import('./pages/relatorios/RelatoriosHubPage.js').then((m) => ({ default: m.RelatoriosHubPage }))) },
      { path: 'relatorios/dre', element: lazyPage(() => import('./pages/relatorios/DrePage.js').then((m) => ({ default: m.DrePage }))) },
      { path: 'relatorios/desempenho', element: lazyPage(() => import('./pages/relatorios/DesempenhoPage.js').then((m) => ({ default: m.DesempenhoPage }))) },
      { path: 'relatorios/indicadores', element: lazyPage(() => import('./pages/relatorios/IndicadoresPage.js').then((m) => ({ default: m.IndicadoresPage }))) },
      { path: 'relatorios/produtividade', element: lazyPage(() => import('./pages/relatorios/ProdutividadePage.js').then((m) => ({ default: m.ProdutividadePage }))) },
      { path: 'relatorios/faturamento-por-tipo', element: lazyPage(() => import('./pages/relatorios/FaturamentoPorTipoPage.js').then((m) => ({ default: m.FaturamentoPorTipoPage }))) },
      { path: 'relatorios/financeiro', element: lazyPage(() => import('./pages/relatorios/FinanceiroPage.js').then((m) => ({ default: m.FinanceiroPage }))) },
      { path: 'relatorios/estoque', element: lazyPage(() => import('./pages/relatorios/EstoquePage.js').then((m) => ({ default: m.EstoquePage }))) },
      { path: 'relatorios/clientes', element: lazyPage(() => import('./pages/relatorios/ClientesRelatorioPage.js').then((m) => ({ default: m.ClientesRelatorioPage }))) },
      { path: 'relatorios/veiculo', element: lazyPage(() => import('./pages/relatorios/HistoricoVeiculoPage.js').then((m) => ({ default: m.HistoricoVeiculoPage }))) },
      { path: 'configuracoes', element: lazyPage(() => import('./pages/configuracoes/ConfiguracoesPage.js').then((m) => ({ default: m.ConfiguracoesPage }))) },
      { path: '*', element: lazyPage(() => import('./pages/NotFoundPage.js').then((m) => ({ default: m.NotFoundPage }))) },
    ],
  },
]);
