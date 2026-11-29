import 'dotenv/config';
import prisma from '../src/lib/prisma';
import { purgeNonLdmAndStartPosVariants } from '../src/lib/aredlCustomCopies';

async function main() {
  const { removed } = await purgeNonLdmAndStartPosVariants();
  const remaining = await prisma.levelVariant.count();
  console.log(JSON.stringify({ removed, remaining }));
}

main()
  .catch((err) => {
    console.error(err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
