/**
 * Version & Changelog registry for EvalChess.
 *
 * STRICT SEPARATION RULE:
 * - `publicChangelog` and `public/version.json` MUST ONLY list player-facing features.
 *   Never mention hidden admin tools, coach arrow overlays, or manual Elo/title controls here.
 * - `privateChangelog` is rendered exclusively inside the hidden AdminPanel.
 */

export interface ChangelogEntry {
  version: string;
  date: string;
  isMajor: boolean;
  title: string;
  changes: string[];
}

export interface RemoteVersionInfo {
  version: string;
  date: string;
  isMajor: boolean;
  title: string;
  highlights: string[];
}

export const CURRENT_APP_VERSION = '1.5.1';
export const CURRENT_VERSION_SHORT = 'v1.5.1';
const SEEN_VERSION_KEY = 'evalchess_seen_version_v1';

/** Public player-facing release history (safe for all players). */
export const publicChangelog: ChangelogEntry[] = [
  {
    version: '1.5.1',
    date: '2027-01-01',
    isMajor: false,
    title: 'Умная авто-отмена AFK, подтверждение реванша и кнопка старта',
    changes: [
      'Авто-отмена теперь отслеживает реальное бездействие (отсутствие движения мыши, касаний и клавиш 1 минуту) — можно спокойно обдумывать сложные ходы без риска обрыва партии',
      'Реванш требует подтверждения от каждого игрока в комнате (1×1 и 2×2) с живыми индикаторами готовности и возможностью отмены',
      'Добавлена кнопка «Начать партию» при сборе игроков в комнате — матч начинается только тогда, когда все готовы',
    ],
  },
  {
    version: '1.5.0',
    date: '2027-01-01',
    isMajor: true,
    title: 'Stockfish 19, звуки доски и классический Эло',
    changes: [
      'Настоящий клиентский движок Stockfish 19 (глубина 15–16) в фоновом Web Worker обновляет шкалу перевеса и классификацию каждого хода в реальном времени',
      'Новая система звуков шахматной доски с приоритетом (конец партии > шах > рокировка > взятие > ход), защитой от наложения, звуком невозможного хода и тиканьем на последних 10 секундах',
      'Классический расчёт рейтинга Эло (K=40 до 20 партий, K=20, K=10 выше 2400) с раздельными рейтингами Пуля / Блиц / Рапид / Боты и отображением +ΔR / -ΔR после партии',
      'Стыкованные панели игроков без лишних рамок, отображение ников ник1/ник2, ELO слева от таймера, авто-отмена партии при 1 минуте бездействия и обновленная верхняя панель',
    ],
  },
  {
    version: '1.4.0',
    date: '2026-12-28',
    isMajor: true,
    title: 'Точная классификация ходов и анализ партий',
    changes: [
      'Точная кривая Win% и оценка ходов (Блестящий, Замечательный, Лучший, Отличный, Хороший, Предусмотрительный, Неточность, Ошибка, Грубая ошибка)',
      'Взвешенная точность партии по волатильности позиции в архиве и разборе ходов',
      'Плавные анимации ходов, взятий, начала и окончания партии',
    ],
  },
  {
    version: '1.3.0',
    date: '2026-12-20',
    isMajor: true,
    title: 'Командный режим 2×2 и живые стрелки',
    changes: [
      'Полноценный командный режим 2 на 2 с общей синхронизацией таймеров и поочерёдными ходами напарников',
      'Командные стрелки на доске (зажмите ПКМ на фигуре) и совместный просчёт тактики через Ctrl + ЛКМ',
      '50 тактических задач и режим интерактивного тренера дебютов',
      'Светлая, ночная и AMOLED-чёрная темы оформления',
    ],
  },
];

/** Private internal history — rendered ONLY inside verified AdminPanel. */
export const privateChangelog: ChangelogEntry[] = [
  {
    version: '1.5.0',
    date: '2027-01-01',
    isMajor: true,
    title: 'Локальный оверлей Stockfish 19, 2×2 ретрансляция (T) и управление игроками',
    changes: [
      'Добавлен локальный тумблер «Показывать стрелки движка на основной доске» (лучший + альтернативный ход Stockfish 19 на глубине 15–16, пунктирные линии)',
      'Адаптация оверлея для 2×2: подсказки работают и в ход напарника; клик по пунктирной стрелке или клавиша T отправляют напарнику обычную командную стрелку',
      'Добавлено управление игроками: ручное изменение Эло (+25, +100, -25, точное значение, сброс) и выдача декоративных титулов (GM, VIP, Чемпион, Beta)',
    ],
  },
  {
    version: '1.4.0',
    date: '2026-12-28',
    isMajor: false,
    title: 'Админ-автоходы и Stockfish 19 NNUE (~4000 ELO)',
    changes: [
      'Интеграция Stockfish 19 NNUE WASM (до глубины 20) для авто-подсказок и авто-ходов администратора с человеческой задержкой 10–20с',
    ],
  },
];

/** Compare semantic versions "a" vs "b": >0 if a > b, 0 if equal, <0 if a < b */
export function compareVersions(a: string, b: string): number {
  const pa = String(a || '0.0.0').replace(/^v/i, '').split('.').map(n => Number(n) || 0);
  const pb = String(b || '0.0.0').replace(/^v/i, '').split('.').map(n => Number(n) || 0);
  const len = Math.max(pa.length, pb.length);
  for (let i = 0; i < len; i++) {
    const da = pa[i] ?? 0;
    const db = pb[i] ?? 0;
    if (da !== db) return da - db;
  }
  return 0;
}

export function getSeenVersion(): string {
  try {
    return localStorage.getItem(SEEN_VERSION_KEY) || '';
  } catch {
    return '';
  }
}

export function markVersionSeen(version: string): void {
  try {
    localStorage.setItem(SEEN_VERSION_KEY, version);
  } catch { /* */ }
}

export async function fetchRemoteVersion(): Promise<RemoteVersionInfo | null> {
  if (typeof fetch === 'undefined') return null;
  try {
    const base = (import.meta.env.BASE_URL || '/').replace(/\/?$/, '/');
    const res = await fetch(`${base}version.json?t=${Date.now()}`, { cache: 'no-store' });
    if (!res.ok) return null;
    const data = await res.json();
    if (!data || typeof data.version !== 'string') return null;
    return {
      version: data.version,
      date: typeof data.date === 'string' ? data.date : '',
      isMajor: Boolean(data.isMajor),
      title: typeof data.title === 'string' ? data.title : `Обновление v${data.version}`,
      highlights: Array.isArray(data.highlights) ? data.highlights.map(String) : [],
    };
  } catch {
    return null;
  }
}
