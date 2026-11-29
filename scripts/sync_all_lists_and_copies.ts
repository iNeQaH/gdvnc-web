import 'dotenv/config';
import prisma from '../src/lib/prisma';
import { applyPendingSchema } from '../src/lib/ensureSchema';
import { checkAndSyncExternalLists } from '../src/lib/autoSyncLists';
import { syncAllAredlCustomCopies } from '../src/lib/aredlCustomCopies';
import { refreshAllLevelBasePp } from '../src/lib/upsertLevel';
import { recalculateAllUsersPp } from '../src/lib/recordUtils';

async function main() {
  console.log('0) Applying pending schema...');
  await applyPendingSchema(prisma);

  console.log('1) Syncing external lists (Pointercrate Top 150 + AREDL 151..N & AREPL Platformer)...');
  const syncRes = await checkAndSyncExternalLists({ force: true });
  console.log('Sync result:', JSON.stringify(syncRes));

  console.log('2) Importing all AREDL & AREPL custom copies into LevelVariant...');
  const copyRes = await syncAllAredlCustomCopies({
    concurrency: 8,
    delayMs: 25,
    onProgress: (done, total, s) => {
      if (done % 250 === 0 || done === total) {
        console.log(
          `Progress ${done}/${total}: created=${s.created} updated=${s.updated} merged=${s.mergedStubs} err=${s.errors}`
        );
      }
    },
  });
  console.log('Custom copies result:', JSON.stringify(copyRes));

  console.log('3) Recalculating all level basePp (dynamic Extreme Demon range + unrated 0 Pt) & user Pt...');
  const levelsUpdated = await refreshAllLevelBasePp();
  const usersRecalculated = await recalculateAllUsersPp();
  console.log('Recalc result:', { levelsUpdated, usersRecalculated });
}

main()
  .catch((err) => {
    console.error(err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
