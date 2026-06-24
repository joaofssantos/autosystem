import { Autocomplete, CircularProgress, TextField } from '@mui/material';
import { useEffect, useMemo, useState } from 'react';

import { clientesApi, type ClienteListItem } from '../services/cadastros.service.js';

export type ClienteOption = { id: string; nome: string; documento?: string | null; telefone?: string | null };

function useDebounced<T>(value: T, delayMs: number): T {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), delayMs);
    return () => clearTimeout(t);
  }, [value, delayMs]);
  return v;
}

export function ClienteSearch(props: {
  value: ClienteOption | null;
  onChange: (cliente: ClienteOption | null) => void;
  disabled?: boolean;
  label?: string;
}) {
  const [inputValue, setInputValue] = useState('');
  const debounced = useDebounced(inputValue, 400);
  const [loading, setLoading] = useState(false);
  const [options, setOptions] = useState<ClienteOption[]>([]);

  useEffect(() => {
    let mounted = true;
    (async () => {
      const q = debounced.trim();
      if (q.length < 2) {
        setOptions([]);
        return;
      }
      setLoading(true);
      try {
        const res = await clientesApi.listar({ page: 1, pageSize: 10, search: q });
        const opts = (res.data ?? []).map((c: ClienteListItem) => ({
          id: c.id,
          nome: c.nome,
          documento: c.documento ?? null,
          telefone: c.telefone ?? null,
        })) as ClienteOption[];
        if (mounted) setOptions(opts);
      } finally {
        if (mounted) setLoading(false);
      }
    })();
    return () => {
      mounted = false;
    };
  }, [debounced]);

  const getLabel = useMemo(
    () => (o: ClienteOption) => (o.documento ? `${o.nome} • ${o.documento}` : o.nome),
    [],
  );

  return (
    <Autocomplete
      value={props.value}
      onChange={(_e, v) => props.onChange(v)}
      inputValue={inputValue}
      onInputChange={(_e, v) => setInputValue(v)}
      options={options}
      getOptionLabel={getLabel}
      loading={loading}
      disabled={props.disabled}
      renderInput={(params) => (
        <TextField
          {...params}
          label={props.label ?? 'Cliente'}
          InputProps={{
            ...params.InputProps,
            endAdornment: (
              <>
                {loading ? <CircularProgress color="inherit" size={18} /> : null}
                {params.InputProps.endAdornment}
              </>
            ),
          }}
        />
      )}
    />
  );
}
