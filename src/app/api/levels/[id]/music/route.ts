import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { fetchGdLevelMusic, type GdSongInfo } from '@/lib/boomlings';
import { isAllDigitsId, UUID_RE } from '@/lib/levelUrl';

export interface JukeboxSong {
  id: string;
  name: string;
  songName: string;
  songURL: string | null;
  ytVideoID: string | null;
  songID: string | null;
  state: string | null;
  filetype: string | null;
  downloadUrl: string | null;
  createdBy: string | null;
  downloads: number;
}

const musicCache = new Map<
  number,
  { originalSong: GdSongInfo | null; jukeboxSongs: JukeboxSong[]; expiresAt: number }
>();

export async function GET(
  _req: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const { id } = await params;
  let gdLevelId: number | null = null;

  if (isAllDigitsId(id)) {
    gdLevelId = Number(id);
  } else if (UUID_RE.test(id)) {
    const lvl = await prisma.level.findUnique({
      where: { id },
      select: { gdLevelId: true },
    });
    gdLevelId = lvl?.gdLevelId ?? null;
  }

  if (!gdLevelId || !Number.isFinite(gdLevelId) || gdLevelId <= 0) {
    return NextResponse.json({ error: 'Invalid level ID' }, { status: 400 });
  }

  const cached = musicCache.get(gdLevelId);
  if (cached && cached.expiresAt > Date.now()) {
    return NextResponse.json({
      success: true,
      gdLevelId,
      originalSong: cached.originalSong,
      jukeboxSongs: cached.jukeboxSongs,
    });
  }

  const [originalSong, sfhResult] = await Promise.all([
    fetchGdLevelMusic(gdLevelId).catch(() => null),
    (async () => {
      try {
        const res = await fetch(
          `https://api.songfilehub.com/songs?levelID=${gdLevelId}`,
          {
            headers: { Accept: 'application/json' },
            signal: AbortSignal.timeout(6000),
            cache: 'no-store',
          }
        );
        if (!res.ok) return [] as JukeboxSong[];
        const arr = await res.json();
        if (!Array.isArray(arr)) return [] as JukeboxSong[];
        return arr.map((item: any) => ({
          id: String(item._id || item.submissionID || Math.random()),
          name: String(item.name || ''),
          songName: String(item.songName || 'Unknown Song'),
          songURL: typeof item.songURL === 'string' ? item.songURL : null,
          ytVideoID: typeof item.ytVideoID === 'string' && item.ytVideoID ? item.ytVideoID : null,
          songID: item.songID ? String(item.songID) : null,
          state: typeof item.state === 'string' ? item.state : null,
          filetype: typeof item.filetype === 'string' ? item.filetype : 'mp3',
          downloadUrl: typeof item.downloadUrl === 'string' ? item.downloadUrl : null,
          createdBy: typeof item.createdBy === 'string' ? item.createdBy : null,
          downloads: Number(item.downloads || 0),
        }));
      } catch {
        return [] as JukeboxSong[];
      }
    })(),
  ]);

  musicCache.set(gdLevelId, {
    originalSong,
    jukeboxSongs: sfhResult,
    expiresAt: Date.now() + 15 * 60 * 1000,
  });

  return NextResponse.json({
    success: true,
    gdLevelId,
    originalSong,
    jukeboxSongs: sfhResult,
  });
}
