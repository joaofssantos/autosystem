import React from 'react';
import ReactDOM from 'react-dom/client';
import { ClerkProvider } from '@clerk/clerk-react';
import { CssBaseline } from '@mui/material';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { RouterProvider } from 'react-router-dom';
import { LocalizationProvider } from '@mui/x-date-pickers';
import { AdapterDateFns } from '@mui/x-date-pickers/AdapterDateFns';
import { ptBR } from 'date-fns/locale';

import { router } from './router.js';
import { env, isValidClerkPublishableKey } from './lib/env.js';
import { ThemeProvider } from './theme/ThemeProvider.js';

const queryClient = new QueryClient();

const AppTree = (
  <QueryClientProvider client={queryClient}>
    <ThemeProvider>
      <CssBaseline />
      <LocalizationProvider dateAdapter={AdapterDateFns} adapterLocale={ptBR}>
        <RouterProvider router={router} />
      </LocalizationProvider>
    </ThemeProvider>
  </QueryClientProvider>
);

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    {isValidClerkPublishableKey(env.CLERK_PUBLISHABLE_KEY) ? (
      <ClerkProvider publishableKey={env.CLERK_PUBLISHABLE_KEY}>{AppTree}</ClerkProvider>
    ) : (
      (console.warn(
        '[Clerk] VITE_CLERK_PUBLISHABLE_KEY inválida/placeholder. Rodando sem ClerkProvider.',
      ),
      AppTree)
    )}
  </React.StrictMode>,
);
