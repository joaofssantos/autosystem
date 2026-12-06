// Regrava os .xml sintéticos desta pasta: `npx tsx test/fixtures/nfe/gerar.ts` (a partir de apps/api).
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { CNPJ_OUTRO, DUPLICATAS_NOTA_5, ITENS_NOTA_5, montarNfe } from './montar-nfe.js';

const dir = path.dirname(fileURLToPath(import.meta.url));
mkdirSync(dir, { recursive: true });
const um = [ITENS_NOTA_5[0]];
const arquivos: Record<string, string> = {
  'nota-5-itens.xml': montarNfe({ itens: ITENS_NOTA_5, duplicatas: DUPLICATAS_NOTA_5 }),
  'nfe-sem-protocolo.xml': montarNfe({ itens: ITENS_NOTA_5, duplicatas: DUPLICATAS_NOTA_5, protocolo: false, numero: '1300' }),
  'sem-cobranca.xml': montarNfe({ itens: um, numero: '1400' }),
  'destinatario-errado.xml': montarNfe({ itens: um, cnpjDest: CNPJ_OUTRO, numero: '1500' }),
  'chave-dv-errado.xml': montarNfe({ itens: um, dvErrado: true, numero: '1600' }),
  'modelo-65.xml': montarNfe({ itens: um, modelo: '65', numero: '1700' }),
  'layout-3-10.xml': montarNfe({ itens: um, versao: '3.10', numero: '1750' }),
  'xxe-arquivo-local.xml': montarNfe({
    itens: um,
    numero: '1800',
    cabecalho: '<!DOCTYPE NFe [<!ENTITY xxe SYSTEM "file:///etc/passwd">]>',
    xNomeEmit: '&xxe;',
  }),
  'xxe-url-externa.xml': montarNfe({
    itens: um,
    numero: '1810',
    cabecalho: '<!DOCTYPE NFe [<!ENTITY xxe SYSTEM "http://127.0.0.1:9/xxe">]>',
    xNomeEmit: '&xxe;',
  }),
  'malformado.xml': '<?xml version="1.0"?><nfeProc><NFe><infNFe Id="NFe1"><ide></infNFe></NFe>',
};
for (const [nome, conteudo] of Object.entries(arquivos)) writeFileSync(path.join(dir, nome), conteudo);
console.log(`${Object.keys(arquivos).length} fixtures gravadas em ${dir}`);
