import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

async function main() {
  const [settings, users] = await Promise.all([
    prisma.setting.count(),
    prisma.user.count(),
  ]);

  console.log(
    JSON.stringify({
      database: 'Neon PostgreSQL',
      settings,
      users,
      status: 'connected',
    })
  );
}

main()
  .catch((error) => {
    console.error(error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
