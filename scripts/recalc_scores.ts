import { refreshAllLevelBasePt } from '../src/lib/upsertLevel';
import { recalculateAllUsersPt } from '../src/lib/recordUtils';
import prisma from '../src/lib/prisma';

async function main() {
  const levels = await refreshAllLevelBasePt();
  const users = await recalculateAllUsersPt();
  console.log(`Updated ${levels} level basePt values and recalculated ${users} players.`);
}

main()
  .catch((error) => {
    console.error(error);
    process.exitCode = 1;
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
