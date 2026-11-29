require('dotenv').config();
const { PrismaClient } = require('@prisma/client');
const prisma = new PrismaClient();

async function main() {
  console.log('Fixing level ratings (only marking ranked non-challenge list levels as RATE)...');
  const res = await prisma.level.updateMany({
    where: {
      ratingType: 'NONE',
      isChallenge: false,
      placement: { not: null },
    },
    data: {
      ratingType: 'RATE',
    },
  });
  console.log(`Updated ${res.count} ranked list levels to RATE.`);
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(() => prisma.$disconnect());
