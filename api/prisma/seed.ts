import { PrismaClient, UserRole } from '@prisma/client';

const prisma = new PrismaClient();

async function main() {
  await prisma.setting.upsert({
    where: { key: 'invoice.rules' },
    update: {},
    create: {
      key: 'invoice.rules',
      jsonValue: {
        vatMode: 'perUnitPaisa',
        discountMode: 'both',
        rounding: 'nearestWholeTaka',
      },
    },
  });

  await prisma.setting.upsert({
    where: { key: 'company' },
    update: {},
    create: {
      key: 'company',
      jsonValue: {
        name: 'Your Medicine Company Ltd.',
        address: 'Dhaka, Bangladesh',
        phone: '',
        depotName: 'Dhaka Depot',
        returnPolicy: 'Goods once sold will not be taken back without prior approval.',
        warrantyText: 'Please check batch and expiry before receiving.',
      },
    },
  });

  await prisma.user.upsert({
    where: { phone: '01700000000' },
    update: {},
    create: {
      name: 'System Admin',
      designation: 'Admin',
      phone: '01700000000',
      passwordHash: 'CHANGE_BEFORE_DEPLOYMENT',
      role: UserRole.ADMIN,
    },
  });
}

main()
  .catch((error) => {
    console.error(error);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
