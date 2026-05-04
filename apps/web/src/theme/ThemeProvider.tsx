import { ThemeProvider as MuiThemeProvider, createTheme } from '@mui/material/styles';
import type { PropsWithChildren } from 'react';

const theme = createTheme({
  palette: {
    mode: 'light',
  },
  shape: { borderRadius: 10 },
});

export function ThemeProvider(props: PropsWithChildren) {
  return <MuiThemeProvider theme={theme}>{props.children}</MuiThemeProvider>;
}

