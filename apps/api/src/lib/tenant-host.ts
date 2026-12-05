export function resolveSchemaFromHost(host: string): string | null {
  const hostname = (host.split(':')[0] ?? host).toLowerCase();
  const subdomain = hostname.split('.')[0] ?? '';
  if (!subdomain || subdomain === 'www' || subdomain === 'app' || subdomain === 'localhost') return null;
  return `oficina_${subdomain.replace(/-/g, '_')}`;
}

