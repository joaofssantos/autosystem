import { getPrismaClient } from '../lib/prisma-tenant.js';
import { seedFinanceiroPadrao } from '../modules/financeiro/financeiro.seed.js';

async function seedTenantDefaults() {
  const schema = process.env.DATABASE_SCHEMA ?? process.env.DEV_TENANT_SCHEMA ?? 'oficina_dev';
  const prisma = getPrismaClient(schema);

  // Configuração padrão do tenant (sempre 1 registro)
  const existingConfig = await prisma.configuracao.findFirst();
  if (!existingConfig) {
    await prisma.configuracao.create({
      data: {
        nomeOficina: 'Oficina',
        diasGarantia: 90,
        textoGarantia: 'Garantia de 90 dias para peças e serviços',
        osNumeroInicial: 1,
      },
    });
  }

  // Tipos de serviço padrão (7 itens)
  const tiposServico = [
    { nome: 'Troca de óleo e filtro', categoria: 'LUBRIFICACAO', descricao: 'Troca de óleo e filtro de óleo' },
    { nome: 'Revisão preventiva', categoria: 'REVISAO', descricao: 'Inspeção preventiva e checklist de itens' },
    { nome: 'Freios (pastilhas/discos)', categoria: 'FREIOS', descricao: 'Serviço no sistema de freios' },
    { nome: 'Suspensão (amortecedores/buchas)', categoria: 'SUSPENSAO', descricao: 'Serviço em suspensão e direção' },
    { nome: 'Injeção/Elétrica (diagnóstico)', categoria: 'ELETRICA', descricao: 'Diagnóstico e reparos elétricos' },
    { nome: 'Ar-condicionado (manutenção)', categoria: 'AR_CONDICIONADO', descricao: 'Carga e manutenção do A/C' },
    { nome: 'Motor (diagnóstico básico)', categoria: 'MOTOR', descricao: 'Diagnóstico inicial de motor' },
  ] as const;

  for (const item of tiposServico) {
    await prisma.tipoServico.upsert({
      where: { nome: item.nome },
      update: { categoria: item.categoria, descricao: item.descricao, ativo: true },
      create: { nome: item.nome, categoria: item.categoria, descricao: item.descricao, ativo: true },
    });
  }

  // Template checklist de entrada padrão (10 itens)
  const template = await prisma.checklistTemplate.upsert({
    where: { nome: 'Entrada Padrão' },
    update: { tipo: 'ENTRADA', ativo: true },
    create: { nome: 'Entrada Padrão', tipo: 'ENTRADA', ativo: true },
  });

  const itens = [
    { categoria: 'Identificação', descricao: 'Placa conferida', ordem: 1 },
    { categoria: 'Documentos', descricao: 'Documentos do veículo', ordem: 2 },
    { categoria: 'Combustível', descricao: 'Nível de combustível', ordem: 3 },
    { categoria: 'Odômetro', descricao: 'KM de entrada registrado', ordem: 4 },
    { categoria: 'Pneus', descricao: 'Condição dos pneus', ordem: 5 },
    { categoria: 'Iluminação', descricao: 'Faróis e lanternas', ordem: 6 },
    { categoria: 'Fluidos', descricao: 'Nível do óleo do motor', ordem: 7 },
    { categoria: 'Fluidos', descricao: 'Nível do líquido de arrefecimento', ordem: 8 },
    { categoria: 'Freios', descricao: 'Ruídos ou vibrações ao frear', ordem: 9 },
    { categoria: 'Carroceria', descricao: 'Avarias aparentes', ordem: 10 },
  ] as const;

  // Evita duplicar itens em execuções repetidas: se já existem, não recria.
  const existingCount = await prisma.checklistTemplateItem.count({ where: { templateId: template.id } });
  if (existingCount === 0) {
    await prisma.checklistTemplateItem.createMany({
      data: itens.map((i) => ({
        templateId: template.id,
        categoria: i.categoria,
        descricao: i.descricao,
        tipo: 'SEMAFORO',
        obrigatorio: false,
        ordem: i.ordem,
      })),
    });
  }

  // Sequência inicial de OS
  await prisma.sequencia.upsert({
    where: { chave: 'os_numero' },
    update: {},
    create: { chave: 'os_numero', valor: 0 },
  });

  // Financeiro: contas (Caixa, Conta Corrente) e formas de pagamento padrão — idempotente
  await seedFinanceiroPadrao(prisma);
}

await seedTenantDefaults();
