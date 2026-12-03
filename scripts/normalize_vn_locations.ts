import { PrismaClient } from '@prisma/client';
import { validateLocation } from '../src/lib/location';

const prisma = new PrismaClient();

async function main() {
  const users = await prisma.user.findMany({
    select: { id: true, country: true },
  });

  let resetToVn = 0;
  let normalizedProv = 0;

  for (const u of users) {
    const raw = (u.country || '').trim();
    if (!raw) {
      await prisma.user.update({ where: { id: u.id }, data: { country: 'Việt Nam' } });
      resetToVn++;
      continue;
    }
    const check = validateLocation(raw);
    if (!check.ok || !check.normalized) {
      await prisma.user.update({ where: { id: u.id }, data: { country: 'Việt Nam' } });
      resetToVn++;
    } else if (check.normalized !== u.country) {
      await prisma.user.update({ where: { id: u.id }, data: { country: check.normalized } });
      normalizedProv++;
    }
  }

  console.log(`Checked ${users.length} users: reset ${resetToVn} to Việt Nam, normalized ${normalizedProv} VN provinces.`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
