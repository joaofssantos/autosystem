import type { PrismaClient, Role as RolePrisma } from '@prisma/client';

// A linha em `usuarios` nasce (e se atualiza) no primeiro request autenticado da equipe: sem ela não há
// limite de desconto por usuário. Só recebe dados do token já verificado pelo Clerk.

export type IdentidadeToken = { id: string; role: string; email?: string; nome?: string };

const PAPEIS: Record<string, RolePrisma> = {
  owner: 'OWNER',
  manager: 'MANAGER',
  receptionist: 'RECEPTIONIST',
  mechanic: 'MECHANIC',
};

// Evita uma escrita por request. A chave inclui os dados do token: mudou o papel, sincroniza na hora.
const TTL_MS = 60_000;
const CACHE_MAX = 5000;
const recentes = new Map<string, { dados: string; ate: number }>();

/** `email` é obrigatório e único: sem claim (ou já usado por outra linha), usa um endereço próprio do sub. */
const emailReserva = (clerkId: string) => `${clerkId}@sem-email.invalid`;

async function gravar(prisma: PrismaClient, quem: IdentidadeToken, role: RolePrisma) {
  const clerkId = quem.id;
  const email = quem.email?.trim() || undefined;
  const nome = quem.nome?.trim() || undefined;
  const nomeNovo = nome ?? email?.split('@')[0] ?? `Usuário ${clerkId.slice(-6)}`;

  let atual = await prisma.usuario.findUnique({ where: { clerkId } });
  if (!atual) {
    // ON CONFLICT DO NOTHING: requisições paralelas (clerkId) ou e-mail repetido não viram erro.
    for (const e of [email, emailReserva(clerkId)]) {
      if (!e) continue;
      await prisma.usuario.createMany({ data: [{ clerkId, nome: nomeNovo, email: e, role }], skipDuplicates: true });
      atual = await prisma.usuario.findUnique({ where: { clerkId } });
      if (atual) break;
    }
  }
  if (!atual || atual.deletedAt) return;

  const emailLivre =
    email && email !== atual.email && !(await prisma.usuario.findUnique({ where: { email }, select: { id: true } }));
  const mudancas = {
    ...(atual.role !== role ? { role } : {}),
    ...(nome && nome !== atual.nome ? { nome } : {}),
    ...(emailLivre ? { email } : {}),
  };
  if (Object.keys(mudancas).length) await prisma.usuario.update({ where: { clerkId }, data: mudancas });
}

/** Cria/atualiza a linha do usuário da equipe. Cliente (portal) não ganha linha. */
export async function sincronizarUsuario(prisma: PrismaClient, schema: string, quem: IdentidadeToken) {
  const role = PAPEIS[quem.role];
  if (!role || !quem.id) return;
  const chave = `${schema}:${quem.id}`;
  const dados = JSON.stringify([role, quem.nome ?? null, quem.email ?? null]);
  const visto = recentes.get(chave);
  if (visto && visto.dados === dados && visto.ate > Date.now()) return;

  await gravar(prisma, quem, role);

  recentes.delete(chave);
  recentes.set(chave, { dados, ate: Date.now() + TTL_MS });
  if (recentes.size > CACHE_MAX) recentes.delete(recentes.keys().next().value as string);
}
