import 'dotenv/config';
import prisma from '../src/lib/prisma';
import { applyPendingSchema } from '../src/lib/ensureSchema';
import { syncAllAredlCustomCopies } from '../src/lib/aredlCustomCopies';

async function main() {
  await applyPendingSchema(prisma);
  console.log('Starting AREDL & AREPL custom copies import...');
  const stats = await syncAllAredlCustomCopies({
    concurrency: 8,
    delayMs: 25,
    onProgress: (done, total, s) => {
      console.log(
        `[${done}/${total}] copiesFoundLevels=${s.levelsWithCopies} created=${s.created} updated=${s.updated} mergedStubs=${s.mergedStubs} errors=${s.errors}`
      );
    },
  });
  console.log('Done:', JSON.stringify(stats, null, 2));
}

main()
  .catch((err) => {
    console.error(err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
