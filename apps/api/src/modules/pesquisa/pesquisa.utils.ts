export const consultaPlacaJobIdPrefix = 'placa:';

export function ensurePlacaUpper(placa: string): string {
  return placa.replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
}

