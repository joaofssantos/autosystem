const FIPE_BASE_URL = 'https://parallelum.com.br/fipe/api/v1';

export type FipeMarca = { codigo: string; nome: string };
export type FipeModelo = { codigo: number; nome: string };
export type FipeAno = { codigo: string; nome: string };

export type FipeValor = {
  Valor: string;
  Marca: string;
  Modelo: string;
  AnoModelo: number;
  Combustivel: string;
  CodigoFipe: string;
  MesReferencia: string;
  TipoVeiculo: number;
  SiglaCombustivel: string;
};

async function fetchJson<T>(url: string): Promise<T> {
  const res = await fetch(url, { headers: { accept: 'application/json' } });
  if (!res.ok) {
    throw new Error(`FIPE request failed: ${res.status} ${res.statusText}`);
  }
  return (await res.json()) as T;
}

export async function listarMarcas(tipo: 'carros' | 'motos' | 'caminhoes' = 'carros'): Promise<FipeMarca[]> {
  return fetchJson<FipeMarca[]>(`${FIPE_BASE_URL}/${tipo}/marcas`);
}

export async function listarModelos(
  marcaId: string,
  tipo: 'carros' | 'motos' | 'caminhoes' = 'carros',
): Promise<FipeModelo[]> {
  const data = await fetchJson<{ modelos: FipeModelo[] }>(`${FIPE_BASE_URL}/${tipo}/marcas/${marcaId}/modelos`);
  return data.modelos ?? [];
}

export async function listarAnos(
  marcaId: string,
  modeloId: string,
  tipo: 'carros' | 'motos' | 'caminhoes' = 'carros',
): Promise<FipeAno[]> {
  return fetchJson<FipeAno[]>(`${FIPE_BASE_URL}/${tipo}/marcas/${marcaId}/modelos/${modeloId}/anos`);
}

export async function consultarValor(
  marcaId: string,
  modeloId: string,
  anoId: string,
  tipo: 'carros' | 'motos' | 'caminhoes' = 'carros',
): Promise<FipeValor> {
  return fetchJson<FipeValor>(`${FIPE_BASE_URL}/${tipo}/marcas/${marcaId}/modelos/${modeloId}/anos/${anoId}`);
}

function normalize(s: string): string {
  return s
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .replace(/[^a-zA-Z0-9 ]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}

export async function tentarEnriquecerComFipe(input: {
  marca: string;
  modelo: string;
  ano: number;
  tipo?: 'carros' | 'motos' | 'caminhoes';
}): Promise<FipeValor | null> {
  const tipo = input.tipo ?? 'carros';
  const marcas = await listarMarcas(tipo);
  const marcaNorm = normalize(input.marca);
  const marca = marcas.find((m) => normalize(m.nome) === marcaNorm) ?? marcas.find((m) => normalize(m.nome).includes(marcaNorm));
  if (!marca) return null;

  const modelos = await listarModelos(marca.codigo, tipo);
  const modeloNorm = normalize(input.modelo);
  const modelo =
    modelos.find((m) => normalize(m.nome) === modeloNorm) ?? modelos.find((m) => normalize(m.nome).includes(modeloNorm));
  if (!modelo) return null;

  const anos = await listarAnos(marca.codigo, String(modelo.codigo), tipo);
  const ano = anos.find((a) => String(input.ano) === a.nome.trim().slice(0, 4)) ?? anos.find((a) => a.nome.includes(String(input.ano)));
  if (!ano) return null;

  return consultarValor(marca.codigo, String(modelo.codigo), ano.codigo, tipo);
}

