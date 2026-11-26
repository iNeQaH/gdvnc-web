import type { PrismaClient } from '@prisma/client';

export const MAX_TAG_NAME_LENGTH = 15;
export const MAX_LEVEL_CATEGORY_TAGS = 15;
export const TAG_NAME_RE = /^[a-zA-Z0-9 .\-+/&'!?]+$/;

export function sanitizeTagName(raw: string): string {
  return String(raw || '').replace(/\s+/g, ' ').trim();
}

export function isValidTagName(raw: string): boolean {
  const s = sanitizeTagName(raw);
  return s.length >= 1 && s.length <= MAX_TAG_NAME_LENGTH && TAG_NAME_RE.test(s);
}

export function normalizeTagList(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of raw) {
    if (typeof item !== 'string') continue;
    const clean = sanitizeTagName(item);
    if (!isValidTagName(clean)) continue;
    const key = clean.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(clean);
    if (out.length >= MAX_LEVEL_CATEGORY_TAGS) break;
  }
  return out;
}

export interface DefaultLevelTagSeed {
  name: string;
  group: 'GAMEPLAY' | 'STYLE' | 'THEME' | 'META';
  icon: string;
  color: string;
  description: string;
}

/**
 * Curated from kampwski.level_tags (Geode SDK) — all names <= 15 chars with original palette colors.
 */
export const DEFAULT_LEVEL_TAGS: DefaultLevelTagSeed[] = [
  // GAMEPLAY
  { name: 'Fast Paced', group: 'GAMEPLAY', icon: 'Zap', color: '#ff3232', description: 'Gameplay nhanh và dồn dập, thường dùng tốc độ x3 hoặc x4.' },
  { name: 'Slow Paced', group: 'GAMEPLAY', icon: 'Clock', color: '#ff7d00', description: 'Gameplay chậm rãi, thường dùng tốc độ x0.5 hoặc x1.' },
  { name: 'Flow', group: 'GAMEPLAY', icon: 'Waves', color: '#ff64ff', description: 'Gameplay mượt theo nhịp chuyển cổng liên tục.' },
  { name: 'Memory', group: 'GAMEPLAY', icon: 'Brain', color: '#0064ff', description: 'Yêu cầu ghi nhớ đường đi hoặc pattern.' },
  { name: 'Learny', group: 'GAMEPLAY', icon: 'BookOpen', color: '#64ff64', description: 'Cần thời gian học và làm quen gameplay.' },
  { name: 'Timing', group: 'GAMEPLAY', icon: 'Crosshair', color: '#32ffff', description: 'Đòi hỏi bấm chính xác từng nhịp để né chướng ngại.' },
  { name: 'Nerve Control', group: 'GAMEPLAY', icon: 'HeartPulse', color: '#007dff', description: 'Đòi hỏi giữ bình tĩnh ở đoạn cuối màn.' },
  { name: 'High CPS', group: 'GAMEPLAY', icon: 'MousePointerClick', color: '#ff64ff', description: 'Yêu cầu tốc độ click/tap rất cao.' },
  { name: 'Chokepoints', group: 'GAMEPLAY', icon: 'AlertTriangle', color: '#ff6464', description: 'Có những đoạn khó vượt trội so với phần còn lại.' },
  { name: 'Duals', group: 'GAMEPLAY', icon: 'Split', color: '#ff6400', description: 'Độ khó chủ yếu đến từ các đoạn Dual.' },
  { name: 'Gimmicky', group: 'GAMEPLAY', icon: 'Puzzle', color: '#00ff78', description: 'Sử dụng cơ chế gameplay độc lạ hoặc trigger đặc biệt.' },
  { name: 'Bossfight', group: 'GAMEPLAY', icon: 'Skull', color: '#ffc83c', description: 'Có trận đấu Boss né đòn hoặc tấn công.' },
  { name: 'Sync', group: 'GAMEPLAY', icon: 'Music', color: '#32ff32', description: 'Gameplay đồng bộ chặt chẽ với nhịp nhạc.' },
  { name: 'Blinds', group: 'GAMEPLAY', icon: 'EyeOff', color: '#00ffff', description: 'Có đoạn khuất tầm nhìn, khó phản xạ trực tiếp.' },
  { name: 'Puzzle', group: 'GAMEPLAY', icon: 'Key', color: '#c86464', description: 'Có các đoạn giải đố để vượt qua.' },
  { name: 'Gravity', group: 'GAMEPLAY', icon: 'ArrowUpDown', color: '#e2e8f0', description: 'Sử dụng hiệu ứng trọng lực cao hoặc thấp.' },
  { name: 'Mirror', group: 'GAMEPLAY', icon: 'FlipHorizontal', color: '#ff6400', description: 'Có đoạn lật ngược màn hình (Mirror portal).' },
  { name: 'Speedrun', group: 'GAMEPLAY', icon: 'Gauge', color: '#6366f1', description: 'Thiết kế để hoàn thành nhanh nhất có thể.' },
  { name: 'Needle', group: 'GAMEPLAY', icon: 'Target', color: '#ff6464', description: 'Platformer cần nhảy chuẩn xác và lách hitbox.' },
  { name: 'Maze', group: 'GAMEPLAY', icon: 'Map', color: '#94a3b8', description: 'Cần tìm đường đúng trong mê cung.' },
  { name: 'Rooms', group: 'GAMEPLAY', icon: 'Grid', color: '#ff4b4b', description: 'Chia màn chơi thành từng phòng riêng biệt.' },
  { name: 'Wave', group: 'GAMEPLAY', icon: 'Activity', color: '#6464ff', description: 'Có các đoạn Wave nổi bật hoặc khó.' },
  { name: 'Ship', group: 'GAMEPLAY', icon: 'Rocket', color: '#ff00ff', description: 'Có các đoạn Ship nổi bật hoặc khó.' },
  { name: 'Cube', group: 'GAMEPLAY', icon: 'Box', color: '#32ff32', description: 'Có các đoạn Cube nổi bật hoặc khó.' },
  { name: 'Ball', group: 'GAMEPLAY', icon: 'Circle', color: '#ff3232', description: 'Có các đoạn Ball nổi bật hoặc khó.' },
  { name: 'UFO', group: 'GAMEPLAY', icon: 'Disc', color: '#ff9600', description: 'Có các đoạn UFO nổi bật hoặc khó.' },
  { name: 'Robot', group: 'GAMEPLAY', icon: 'Bot', color: '#e2e8f0', description: 'Có các đoạn Robot nổi bật hoặc khó.' },
  { name: 'Spider', group: 'GAMEPLAY', icon: 'Bug', color: '#9600ff', description: 'Có các đoạn Spider nổi bật hoặc khó.' },
  { name: 'Swing', group: 'GAMEPLAY', icon: 'Orbit', color: '#ffff00', description: 'Có các đoạn Swing nổi bật hoặc khó.' },
  { name: 'Jetpack', group: 'GAMEPLAY', icon: 'Flame', color: '#ff00ff', description: 'Có các đoạn Jetpack nổi bật hoặc khó.' },

  // STYLE
  { name: 'Standard', group: 'STYLE', icon: 'Square', color: '#ff4b4b', description: 'Phong cách vật thể mặc định kiểu RobTop.' },
  { name: 'Layout', group: 'STYLE', icon: 'PenTool', color: '#0091ff', description: 'Không trang trí block, tập trung vào gameplay.' },
  { name: 'Design', group: 'STYLE', icon: 'Layers', color: '#e1b432', description: 'Trang trí block design truyền thống.' },
  { name: 'Glow', group: 'STYLE', icon: 'Sparkles', color: '#c800ff', description: 'Phong cách dùng nhiều hiệu ứng ánh sáng Glow.' },
  { name: 'Effect', group: 'STYLE', icon: 'Wand2', color: '#645aff', description: 'Tập trung vào hiệu ứng hình ảnh và trigger.' },
  { name: 'Modern', group: 'STYLE', icon: 'Shapes', color: '#78ffff', description: 'Thiết kế phẳng, hình khối gọn gàng, phối màu hiện đại.' },
  { name: 'Simplism', group: 'STYLE', icon: 'Minus', color: '#ffb478', description: 'Tối giản, ít chi tiết trang trí rối mắt.' },
  { name: 'Art', group: 'STYLE', icon: 'Palette', color: '#ff2d78', description: 'Sử dụng tranh vẽ Art làm điểm nhấn chính.' },
  { name: 'Realism', group: 'STYLE', icon: 'Trees', color: '#64823c', description: 'Art chi tiết cao mô phỏng tả thực.' },
  { name: 'Pixel', group: 'STYLE', icon: 'Grid3x3', color: '#78ff46', description: 'Chủ yếu dùng pixel block mặc định của 2.2.' },
  { name: 'Core', group: 'STYLE', icon: 'Cpu', color: '#94a3b8', description: 'Cấu trúc dày đặc và chi tiết cực kỳ phức tạp.' },
  { name: 'Atmospheric', group: 'STYLE', icon: 'CloudFog', color: '#6e8291', description: 'Tạo bầu không khí và chiều sâu thị giác mạnh.' },
  { name: 'Experimental', group: 'STYLE', icon: 'FlaskConical', color: '#19ff19', description: 'Thử nghiệm phong cách trang trí mới lạ.' },
  { name: 'Circles', group: 'STYLE', icon: 'Sun', color: '#ff4b4b', description: 'Phong cách Nine Circles nhấp nháy ở đoạn Wave.' },
  { name: 'Sunset', group: 'STYLE', icon: 'Sunset', color: '#ff4619', description: 'Nền hoàng hôn cam đỏ với khối đen tương phản.' },

  // THEME
  { name: '1.0', group: 'THEME', icon: 'History', color: '#0091ff', description: 'Chủ đề phong cách phiên bản 1.0.' },
  { name: '1.9', group: 'THEME', icon: 'History', color: '#ff00ff', description: 'Chủ đề phong cách phiên bản 1.9.' },
  { name: 'Hell', group: 'THEME', icon: 'Flame', color: '#ff0000', description: 'Chủ đề địa ngục, tông đỏ đen và lửa.' },
  { name: 'Heaven', group: 'THEME', icon: 'Feather', color: '#f0f0ff', description: 'Chủ đề thiên đường, tông trắng vàng và mây.' },
  { name: 'Space', group: 'THEME', icon: 'Stars', color: '#0064ff', description: 'Chủ đề vũ trụ, hành tinh và bầu trời sao.' },
  { name: 'Night', group: 'THEME', icon: 'Moon', color: '#645ad2', description: 'Chủ đề ban đêm với tông màu tối.' },
  { name: 'Dark', group: 'THEME', icon: 'MoonStar', color: '#646464', description: 'Hình ảnh tối, u ám.' },
  { name: 'Cold', group: 'THEME', icon: 'Snowflake', color: '#32c8ff', description: 'Chủ đề băng tuyết, lạnh giá.' },
  { name: 'Aquatic', group: 'THEME', icon: 'Droplets', color: '#0096ff', description: 'Chủ đề đại dương và dưới nước.' },
  { name: 'Cave', group: 'THEME', icon: 'Mountain', color: '#7d7d7d', description: 'Chủ đề hang động, đá tối.' },
  { name: 'Factory', group: 'THEME', icon: 'Factory', color: '#a0a0a0', description: 'Chủ đề nhà máy công nghiệp, máy móc.' },
  { name: 'Fantasy', group: 'THEME', icon: 'Sparkle', color: '#c896ff', description: 'Chủ đề phép thuật và thế giới giả tưởng.' },
  { name: 'Horror', group: 'THEME', icon: 'Ghost', color: '#960000', description: 'Chủ đề kinh dị, rùng rợn.' },
  { name: 'Monochromatic', group: 'THEME', icon: 'Contrast', color: '#94a3b8', description: 'Sử dụng một bảng màu đơn sắc xuyên suốt.' },
  { name: 'Colorful', group: 'THEME', icon: 'Rainbow', color: '#ff00ff', description: 'Bảng màu đa dạng, rực rỡ.' },
  { name: 'Retro', group: 'THEME', icon: 'Gamepad2', color: '#00ff00', description: 'Thẩm mỹ retro, đường nét neon cổ điển.' },
  { name: 'Futuristic', group: 'THEME', icon: 'Rocket', color: '#32ffff', description: 'Chủ đề tương lai, công nghệ cao.' },

  // META
  { name: 'Collab', group: 'META', icon: 'Users', color: '#64ff64', description: 'Màn chơi hợp tác giữa nhiều Creator.' },
  { name: 'NONG', group: 'META', icon: 'Music', color: '#5050ff', description: 'Dùng nhạc ngoài Newgrounds (cần tải file thay thế).' },
  { name: 'XXL', group: 'META', icon: 'Timer', color: '#646496', description: 'Thời lượng siêu dài (trên 4 phút Classic / 15 phút Plat).' },
  { name: '2P', group: 'META', icon: 'Users2', color: '#ff7800', description: 'Có chế độ 2 người chơi (2-Player).' },
  { name: 'Remake', group: 'META', icon: 'RefreshCw', color: '#c89664', description: 'Làm lại từ một màn chơi khác.' },
  { name: 'Flashy', group: 'META', icon: 'Zap', color: '#ffff00', description: 'Nhiều ánh sáng nhấp nháy mạnh.' },
  { name: '3D', group: 'META', icon: 'Box', color: '#9696ff', description: 'Có hiệu ứng 3D ảnh hưởng đến gameplay.' },
  { name: 'Story', group: 'META', icon: 'BookOpen', color: '#969696', description: 'Màn chơi có cốt truyện.' },
  { name: 'Fixed Hitboxes', group: 'META', icon: 'ShieldCheck', color: '#e2e8f0', description: 'Sửa hitbox chính xác hơn mặc định.' },
  { name: 'Multi Path', group: 'META', icon: 'GitBranch', color: '#ff64ff', description: 'Có nhiều nhánh đường để đi.' },
];

let seededOnce = false;

export async function ensureDefaultLevelTagsSeeded(db: PrismaClient): Promise<void> {
  if (seededOnce) return;
  try {
    const count = await db.levelCategoryTag.count();
    if (count === 0) {
      await db.levelCategoryTag.createMany({
        data: DEFAULT_LEVEL_TAGS.map((tag, idx) => ({
          name: tag.name,
          group: tag.group,
          icon: tag.icon,
          color: tag.color,
          description: tag.description,
          effect: 'none',
          sortOrder: DEFAULT_LEVEL_TAGS.length - idx,
        })),
        skipDuplicates: true,
      });
    }
    seededOnce = true;
  } catch (err) {
    console.warn('[levelTagsCatalog] seed skipped:', err);
  }
}
