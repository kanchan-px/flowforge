import { prisma } from "@/lib/prisma";

/**
 * Looks at the projects a user owns:
 * - shared: projects that have at least one OTHER member (these block deletion)
 * - soloCount: projects only they belong to (these are deleted with the account)
 */
export async function getOwnedProjectsSummary(userId: string) {
  const [shared, soloCount] = await Promise.all([
    prisma.project.findMany({
      where: {
        ownerId: userId,
        members: { some: { userId: { not: userId } } },
      },
      select: { id: true, name: true },
      orderBy: { name: "asc" },
      take: 10,
    }),
    prisma.project.count({
      where: {
        ownerId: userId,
        members: { none: { userId: { not: userId } } },
      },
    }),
  ]);

  return { shared, soloCount };
}