import { env } from './env.js';

export type DadosBrutosPlaca = {
  placa: string;
  marca: string;
  modelo: string;
  ano: number;
  combustivel?: string | null;
  chassi?: string | null;
  cor?: string | null;
  motor?: string | null;
  fonte?: string | null;
};

function sanitizePlaca(placa: string): string {
  return placa.replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
}

function mockPlaca(placa: string): DadosBrutosPlaca {
  const p = sanitizePlaca(placa);
  return {
    placa: p,
    marca: 'FIAT',
    modelo: 'PALIO',
    ano: 2014,
    combustivel: 'FLEX',
    chassi: '9BD00000000000000',
    cor: 'PRATA',
    motor: '1.0',
    fonte: 'mock',
  };
}

async function fetchJson<T>(url: string, headers: Record<string, string>): Promise<T> {
  const res = await fetch(url, { headers });
  if (!res.ok) {
    throw new Error(`Placa API request failed: ${res.status} ${res.statusText}`);
  }
  return (await res.json()) as T;
}

export async function consultarPlaca(placa: string): Promise<DadosBrutosPlaca> {
  if (env.NODE_ENV === 'development') {
    return mockPlaca(placa);
  }

  const apiUrl = env.PLACA_API_URL;
  const apiKey = env.PLACA_API_KEY;
  if (!apiUrl || !apiKey) {
    throw new Error('PLACA_API_URL/PLACA_API_KEY não configurados');
  }

  const p = sanitizePlaca(placa);
  const url = `${apiUrl.replace(/\/$/, '')}/placa/${p}`;

  const raw = await fetchJson<unknown>(url, { accept: 'application/json', authorization: `Bearer ${apiKey}` });

  // Normalização tolerante (APIs variam bastante). Preferimos mapear o mínimo necessário.
  if (typeof raw !== 'object' || raw === null) {
    throw new Error('Resposta inválida da API de placa');
  }

  const obj = raw as Record<string, unknown>;

  const marca = typeof obj.marca === 'string' ? obj.marca : typeof obj.Marca === 'string' ? obj.Marca : '';
  const modelo = typeof obj.modelo === 'string' ? obj.modelo : typeof obj.Modelo === 'string' ? obj.Modelo : '';
  const anoVal = obj.ano ?? obj.AnoModelo ?? obj.anoModelo;
  const ano = typeof anoVal === 'number' ? anoVal : typeof anoVal === 'string' ? Number(anoVal) : NaN;

  if (!marca || !modelo || !Number.isFinite(ano)) {
    throw new Error('Campos obrigatórios ausentes na API de placa (marca/modelo/ano)');
  }

  const combustivel =
    typeof obj.combustivel === 'string'
      ? obj.combustivel
      : typeof obj.Combustivel === 'string'
        ? obj.Combustivel
        : null;

  const chassi = typeof obj.chassi === 'string' ? obj.chassi : typeof obj.Chassi === 'string' ? obj.Chassi : null;
  const cor = typeof obj.cor === 'string' ? obj.cor : typeof obj.Cor === 'string' ? obj.Cor : null;
  const motor = typeof obj.motor === 'string' ? obj.motor : typeof obj.Motor === 'string' ? obj.Motor : null;

  return { placa: p, marca, modelo, ano, combustivel, chassi, cor, motor, fonte: 'api' };
}

