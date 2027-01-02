/**
 * Crisp custom vector SVG icons exposed as data-URI image URLs (`data:image/svg+xml,...`)
 * so every UI icon and move-quality badge renders via `<img src={...} />` cleanly
 * across GitHub Pages (/EvalChess/), Render, Cloudflare, and offline environments.
 */

function svgDataUrl(svg: string): string {
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg.trim().replace(/\s+/g, ' '))}`;
}

export type IconName =
  // Navigation & Top Bar
  | 'crown'
  | 'play'
  | 'history'
  | 'puzzle'
  | 'trainer'
  | 'settings'
  | 'sun'
  | 'moon'
  | 'oled'
  | 'eye'
  // Players & Modes
  | 'user'
  | 'plus'
  | 'bot'
  | 'users'
  | 'dice'
  | 'king-white'
  | 'king-black'
  | 'balance'
  | 'globe'
  | 'lock'
  | 'swords'
  | 'clock'
  | 'copy'
  | 'chat'
  | 'calc'
  // Game Actions & Results
  | 'flag'
  | 'handshake'
  | 'rematch'
  | 'analyze'
  | 'trophy'
  | 'defeat'
  | 'draw-medal'
  | 'check'
  | 'close'
  // Replay Controls
  | 'step-first'
  | 'step-prev'
  | 'step-next'
  | 'step-last'
  | 'flip'
  // Move Quality Badges (white glyphs for colored circles)
  | 'badge-brilliant'
  | 'badge-great'
  | 'badge-best'
  | 'badge-excellent'
  | 'badge-good'
  | 'badge-foresight'
  | 'badge-inaccuracy'
  | 'badge-mistake'
  | 'badge-blunder';

export const ICON_URLS: Record<IconName, string> = {
  crown: svgDataUrl(`
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none">
      <path d="M3 18h18l-1.5-9-4.5 4-3-6-3 6-4.5-4L3 18z" fill="#4F46E5" stroke="#312E81" stroke-width="1.5" stroke-linejoin="round"/>
      <rect x="3" y="18.5" width="18" height="2.5" rx="1.2" fill="#6366F1"/>
      <circle cx="12" cy="5" r="1.4" fill="#F59E0B"/>
      <circle cx="3.8" cy="8.2" r="1.2" fill="#F59E0B"/>
      <circle cx="20.2" cy="8.2" r="1.2" fill="#F59E0B"/>
    </svg>
  `),
  user: svgDataUrl(`
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none">
      <circle cx="12" cy="8" r="4" fill="#6366F1" stroke="#312E81" stroke-width="1.5"/>
      <path d="M4.5 20c0-3.6 3.4-6.2 7.5-6.2s7.5 2.6 7.5 6.2" fill="#818CF8" stroke="#312E81" stroke-width="1.5" stroke-linecap="round"/>
    </svg>
  `),
  plus: svgDataUrl(`
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none">
      <path d="M12 5v14M5 12h14" stroke="#FFFFFF" stroke-width="2.4" stroke-linecap="round"/>
    </svg>
  `),
  play: svgDataUrl(`
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none">
      <path d="M12 3a3.2 3.2 0 0 1 2.2 5.5l1.3 5.5H8.5l1.3-5.5A3.2 3.2 0 0 1 12 3z" fill="#6366F1" stroke="#312E81" stroke-width="1.4" stroke-linejoin="round"/>
      <rect x="7" y="14.5" width="10" height="2.2" rx="1.1" fill="#818CF8"/>
      <path d="M5.5 20h13l-1.2-2.5H6.7L5.5 20z" fill="#4F46E5" stroke="#312E81" stroke-width="1.3" stroke-linejoin="round"/>
    </svg>
  `),
  history: svgDataUrl(`
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none">
      <path d="M4.5 12a7.5 7.5 0 1 0 2.2-5.3L4.5 9" stroke="#6366F1" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
      <path d="M4.5 4.8V9h4.2" stroke="#6366F1" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
      <path d="M12 7.8v4.5l3 1.8" stroke="#F59E0B" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
    </svg>
  `),
  puzzle: svgDataUrl(`
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none">
      <path d="M10.5 3.5a2 2 0 1 1 3 0V5h4a1.5 1.5 0 0 1 1.5 1.5v4h1.5a2 2 0 1 1 0 3H19v4a1.5 1.5 0 0 1-1.5 1.5h-4v-1.5a2 2 0 1 0-3 0V19h-4A1.5 1.5 0 0 1 5 17.5v-4h1.5a2 2 0 1 0 0-3H5v-4A1.5 1.5 0 0 1 6.5 5h4V3.5z" fill="#10B981" stroke="#065F46" stroke-width="1.4" stroke-linejoin="round"/>
    </svg>
  `),
  trainer: svgDataUrl(`
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none">
      <path d="M12 4L2.5 9 12 14l9.5-5L12 4z" fill="#3B82F6" stroke="#1E3A8A" stroke-width="1.4" stroke-linejoin="round"/>
      <path d="M6 11.5v4.8c0 1.4 2.7 2.7 6 2.7s6-1.3 6-2.7v-4.8" stroke="#1D4ED8" stroke-width="1.8" stroke-linecap="round"/>
      <path d="M20 10.5v5.5" stroke="#F59E0B" stroke-width="1.8" stroke-linecap="round"/>
      <circle cx="20" cy="17" r="1.4" fill="#F59E0B"/>
    </svg>
  `),
  settings: svgDataUrl(`
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none">
      <circle cx="12" cy="12" r="3.2" fill="#6366F1"/>
      <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33h.08a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82v.08a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" stroke="#64748B" stroke-width="1.7" stroke-linejoin="round"/>
    </svg>
  `),
  sun: svgDataUrl(`
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none">
      <circle cx="12" cy="12" r="4.5" fill="#F59E0B" stroke="#D97706" stroke-width="1.5"/>
      <path d="M12 2.5v2.2M12 19.3v2.2M4.9 4.9l1.6 1.6M17.5 17.5l1.6 1.6M2.5 12h2.2M19.3 12h2.2M4.9 19.1l1.6-1.6M17.5 6.5l1.6-1.6" stroke="#F59E0B" stroke-width="2" stroke-linecap="round"/>
    </svg>
  `),
  moon: svgDataUrl(`
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none">
      <path d="M20.2 14.8A8.3 8.3 0 0 1 9.2 3.8a8.5 8.5 0 1 0 11 11z" fill="#818CF8" stroke="#4F46E5" stroke-width="1.5" stroke-linejoin="round"/>
      <circle cx="17.5" cy="6.2" r="1.2" fill="#FDE047"/>
      <circle cx="14.5" cy="4.2" r="0.8" fill="#FDE047"/>
    </svg>
  `),
  oled: svgDataUrl(`
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none">
      <rect x="3" y="3" width="18" height="18" rx="5" fill="#09090B" stroke="#71717A" stroke-width="1.8"/>
      <circle cx="12" cy="12" r="4.2" fill="#18181B" stroke="#E4E4E7" stroke-width="1.5"/>
      <circle cx="12" cy="12" r="1.5" fill="#818CF8"/>
    </svg>
  `),
  eye: svgDataUrl(`
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none">
      <path d="M2.5 12s3.5-6.5 9.5-6.5S21.5 12 21.5 12s-3.5 6.5-9.5 6.5S2.5 12 2.5 12z" stroke="#6366F1" stroke-width="1.9" stroke-linejoin="round"/>
      <circle cx="12" cy="12" r="3" fill="#6366F1"/>
    </svg>
  `),
  bot: svgDataUrl(`
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none">
      <path d="M12 3v3" stroke="#6366F1" stroke-width="2" stroke-linecap="round"/>
      <circle cx="12" cy="2.6" r="1.3" fill="#F59E0B"/>
      <rect x="4" y="6.5" width="16" height="13" rx="3.5" fill="#6366F1" stroke="#312E81" stroke-width="1.4"/>
      <circle cx="9.2" cy="12.2" r="1.7" fill="#E0E7FF"/>
      <circle cx="14.8" cy="12.2" r="1.7" fill="#E0E7FF"/>
      <path d="M9 16.2h6" stroke="#C7D2FE" stroke-width="1.7" stroke-linecap="round"/>
    </svg>
  `),
  users: svgDataUrl(`
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none">
      <circle cx="9" cy="8.5" r="3.2" fill="#3B82F6"/>
      <path d="M3.5 19c0-3 2.5-5 5.5-5s5.5 2 5.5 5" fill="#60A5FA" stroke="#1D4ED8" stroke-width="1.4" stroke-linecap="round"/>
      <circle cx="16.5" cy="9.5" r="2.5" fill="#8B5CF6"/>
      <path d="M15.2 14.3c2.4.4 4.8 1.9 4.8 4.7" stroke="#6D28D9" stroke-width="1.6" stroke-linecap="round"/>
    </svg>
  `),
  dice: svgDataUrl(`
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none">
      <rect x="3.5" y="3.5" width="17" height="17" rx="3.5" fill="#6366F1" stroke="#312E81" stroke-width="1.5"/>
      <circle cx="8.2" cy="8.2" r="1.4" fill="#FFFFFF"/>
      <circle cx="15.8" cy="8.2" r="1.4" fill="#FFFFFF"/>
      <circle cx="12" cy="12" r="1.4" fill="#FDE047"/>
      <circle cx="8.2" cy="15.8" r="1.4" fill="#FFFFFF"/>
      <circle cx="15.8" cy="15.8" r="1.4" fill="#FFFFFF"/>
    </svg>
  `),
  'king-white': svgDataUrl(`
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none">
      <path d="M12 3v4M10 5h4" stroke="#334155" stroke-width="1.8" stroke-linecap="round"/>
      <path d="M6.5 18.5h11l1.5-7.5-3.8 2-3.2-4.5-3.2 4.5-3.8-2 1.5 7.5z" fill="#F8FAFC" stroke="#334155" stroke-width="1.6" stroke-linejoin="round"/>
      <rect x="6" y="18.5" width="12" height="2.4" rx="1.2" fill="#E2E8F0" stroke="#334155" stroke-width="1.4"/>
    </svg>
  `),
  'king-black': svgDataUrl(`
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none">
      <path d="M12 3v4M10 5h4" stroke="#CBD5E1" stroke-width="1.8" stroke-linecap="round"/>
      <path d="M6.5 18.5h11l1.5-7.5-3.8 2-3.2-4.5-3.2 4.5-3.8-2 1.5 7.5z" fill="#1E293B" stroke="#CBD5E1" stroke-width="1.5" stroke-linejoin="round"/>
      <rect x="6" y="18.5" width="12" height="2.4" rx="1.2" fill="#0F172A" stroke="#CBD5E1" stroke-width="1.4"/>
    </svg>
  `),
  balance: svgDataUrl(`
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none">
      <path d="M12 4v15M7 19h10M5 8h14" stroke="#6366F1" stroke-width="1.8" stroke-linecap="round"/>
      <path d="M5 8l-2.5 5h5L5 8zM19 8l-2.5 5h5L19 8z" fill="#A5B4FC" stroke="#4F46E5" stroke-width="1.3" stroke-linejoin="round"/>
    </svg>
  `),
  globe: svgDataUrl(`
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none">
      <circle cx="12" cy="12" r="8.5" fill="#EFF6FF" stroke="#3B82F6" stroke-width="1.8"/>
      <ellipse cx="12" cy="12" rx="4" ry="8.5" stroke="#3B82F6" stroke-width="1.5"/>
      <path d="M3.8 9.2h16.4M3.8 14.8h16.4" stroke="#3B82F6" stroke-width="1.4"/>
    </svg>
  `),
  lock: svgDataUrl(`
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none">
      <rect x="5" y="10.5" width="14" height="10" rx="2.5" fill="#E0E7FF" stroke="#4F46E5" stroke-width="1.8"/>
      <path d="M8.5 10.5V7.8a3.5 3.5 0 0 1 7 0v2.7" stroke="#4F46E5" stroke-width="1.8" stroke-linecap="round"/>
      <circle cx="12" cy="15.2" r="1.4" fill="#4F46E5"/>
    </svg>
  `),
  swords: svgDataUrl(`
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none">
      <path d="M5 19l9.5-9.5L19 4l-5.5 4.5L4 18l1 1z" fill="#818CF8" stroke="#312E81" stroke-width="1.4" stroke-linejoin="round"/>
      <path d="M19 19l-9.5-9.5L5 4l5.5 4.5L20 18l-1 1z" fill="#F59E0B" stroke="#78350F" stroke-width="1.4" stroke-linejoin="round"/>
    </svg>
  `),
  clock: svgDataUrl(`
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none">
      <circle cx="12" cy="12" r="8.5" fill="#FEF3C7" stroke="#D97706" stroke-width="1.8"/>
      <path d="M12 7.2V12l3.4 2" stroke="#92400E" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
    </svg>
  `),
  copy: svgDataUrl(`
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none">
      <rect x="8.5" y="8.5" width="11" height="11" rx="2" fill="#E0E7FF" stroke="#4F46E5" stroke-width="1.7"/>
      <path d="M5.5 15.5h-1a1.5 1.5 0 0 1-1.5-1.5v-9A1.5 1.5 0 0 1 4.5 3.5h9A1.5 1.5 0 0 1 15 5v1" stroke="#6366F1" stroke-width="1.7" stroke-linecap="round"/>
    </svg>
  `),
  chat: svgDataUrl(`
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none">
      <path d="M4 6.5A2.5 2.5 0 0 1 6.5 4h11A2.5 2.5 0 0 1 20 6.5v7A2.5 2.5 0 0 1 17.5 16H9l-4.5 4v-4H6.5A2.5 2.5 0 0 1 4 13.5v-7z" fill="#6366F1" stroke="#312E81" stroke-width="1.4" stroke-linejoin="round"/>
      <circle cx="9" cy="10" r="1.2" fill="#FFFFFF"/>
      <circle cx="12" cy="10" r="1.2" fill="#FFFFFF"/>
      <circle cx="15" cy="10" r="1.2" fill="#FFFFFF"/>
    </svg>
  `),
  calc: svgDataUrl(`
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none">
      <rect x="4" y="3" width="16" height="18" rx="3" fill="#06B6D4" stroke="#0E7490" stroke-width="1.5"/>
      <rect x="7" y="6" width="10" height="3.5" rx="1" fill="#ECFEFF"/>
      <circle cx="8.5" cy="13" r="1.2" fill="#FFFFFF"/>
      <circle cx="12" cy="13" r="1.2" fill="#FFFFFF"/>
      <circle cx="15.5" cy="13" r="1.2" fill="#FFFFFF"/>
      <circle cx="8.5" cy="17" r="1.2" fill="#FFFFFF"/>
      <circle cx="12" cy="17" r="1.2" fill="#FFFFFF"/>
      <circle cx="15.5" cy="17" r="1.2" fill="#FDE047"/>
    </svg>
  `),
  flag: svgDataUrl(`
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none">
      <path d="M5.5 3.5v17" stroke="#EF4444" stroke-width="2.1" stroke-linecap="round"/>
      <path d="M6.5 4.5h11.5l-2.4 4.2 2.4 4.3H6.5V4.5z" fill="#FCA5A5" stroke="#DC2626" stroke-width="1.5" stroke-linejoin="round"/>
    </svg>
  `),
  handshake: svgDataUrl(`
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none">
      <path d="M3 10.5l4-4 3.5 2.5h3L17 6.5l4 4-3 3.5-2.5 2.5a2 2 0 0 1-2.8 0l-3.7-3.2L6 14l-3-3.5z" fill="#FDE68A" stroke="#B45309" stroke-width="1.5" stroke-linejoin="round"/>
      <path d="M9.5 11.5l2.5 2.2 3-2.7" stroke="#92400E" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/>
    </svg>
  `),
  rematch: svgDataUrl(`
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none">
      <path d="M19.5 12a7.5 7.5 0 1 1-2.1-5.2L20 9.2" stroke="#FFFFFF" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"/>
      <path d="M20 4.5v4.7h-4.7" stroke="#FFFFFF" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"/>
    </svg>
  `),
  analyze: svgDataUrl(`
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none">
      <circle cx="10.8" cy="10.8" r="6.2" fill="#E0E7FF" stroke="#4F46E5" stroke-width="1.9"/>
      <path d="M15.6 15.6L20.5 20.5" stroke="#4F46E5" stroke-width="2.3" stroke-linecap="round"/>
      <path d="M8.5 12.2l1.7-2 1.6 1.4 2-2.6" stroke="#16A34A" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"/>
    </svg>
  `),
  trophy: svgDataUrl(`
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none">
      <path d="M7 4h10v5.5a5 5 0 0 1-10 0V4z" fill="#FBBF24" stroke="#B45309" stroke-width="1.5"/>
      <path d="M7 6H4.5a2 2 0 0 0 0 4H7M17 6h2.5a2 2 0 0 1 0 4H17" stroke="#D97706" stroke-width="1.7" stroke-linecap="round"/>
      <path d="M12 14.5V18M8.5 20h7l-1-2h-5l-1 2z" fill="#F59E0B" stroke="#B45309" stroke-width="1.4" stroke-linejoin="round"/>
    </svg>
  `),
  defeat: svgDataUrl(`
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none">
      <circle cx="12" cy="12" r="9" fill="#FEE2E2" stroke="#DC2626" stroke-width="1.8"/>
      <path d="M8.5 8.5l7 7M15.5 8.5l-7 7" stroke="#DC2626" stroke-width="2.3" stroke-linecap="round"/>
    </svg>
  `),
  'draw-medal': svgDataUrl(`
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none">
      <circle cx="12" cy="12" r="9" fill="#FEF3C7" stroke="#D97706" stroke-width="1.8"/>
      <path d="M8 9.8h8M8 14.2h8" stroke="#B45309" stroke-width="2.2" stroke-linecap="round"/>
    </svg>
  `),
  check: svgDataUrl(`
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none">
      <circle cx="12" cy="12" r="9" fill="#DCFCE7" stroke="#16A34A" stroke-width="1.8"/>
      <path d="M8 12.2l2.8 2.8L16.5 9" stroke="#15803D" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"/>
    </svg>
  `),
  close: svgDataUrl(`
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none">
      <path d="M6.5 6.5l11 11M17.5 6.5l-11 11" stroke="#64748B" stroke-width="2.2" stroke-linecap="round"/>
    </svg>
  `),
  'step-first': svgDataUrl(`
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none">
      <path d="M6 6v12" stroke="#6366F1" stroke-width="2.2" stroke-linecap="round"/>
      <path d="M18 6.5L10.5 12 18 17.5V6.5z" fill="#6366F1"/>
    </svg>
  `),
  'step-prev': svgDataUrl(`
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none">
      <path d="M15.5 6L8.5 12l7 6V6z" fill="#6366F1"/>
    </svg>
  `),
  'step-next': svgDataUrl(`
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none">
      <path d="M8.5 6l7 6-7 6V6z" fill="#6366F1"/>
    </svg>
  `),
  'step-last': svgDataUrl(`
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none">
      <path d="M18 6v12" stroke="#6366F1" stroke-width="2.2" stroke-linecap="round"/>
      <path d="M6 6.5L13.5 12 6 17.5V6.5z" fill="#6366F1"/>
    </svg>
  `),
  flip: svgDataUrl(`
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none">
      <path d="M8 4v15M8 4L5 7M8 4l3 3" stroke="#6366F1" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
      <path d="M16 20V5M16 20l-3-3M16 20l3-3" stroke="#6366F1" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
    </svg>
  `),

  // ---- Move Classification White Vector Glyphs (inside colored circular badges) ----
  'badge-brilliant': svgDataUrl(`
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none">
      <path d="M8 4.5v9.5M15 4.5v9.5" stroke="#FFFFFF" stroke-width="2.8" stroke-linecap="round"/>
      <circle cx="8" cy="18.6" r="1.7" fill="#FFFFFF"/>
      <circle cx="15" cy="18.6" r="1.7" fill="#FFFFFF"/>
      <path d="M19.5 3.5l.6 1.8 1.8.6-1.8.6-.6 1.8-.6-1.8-1.8-.6 1.8-.6.6-1.8z" fill="#E0F2FE"/>
    </svg>
  `),
  'badge-great': svgDataUrl(`
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none">
      <path d="M12 4.2v10.2" stroke="#FFFFFF" stroke-width="3.2" stroke-linecap="round"/>
      <circle cx="12" cy="19" r="2" fill="#FFFFFF"/>
    </svg>
  `),
  'badge-best': svgDataUrl(`
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none">
      <path d="M12 3.2l2.6 5.4 6 .8-4.3 4.2 1 6-5.3-2.8-5.3 2.8 1-6-4.3-4.2 6-.8L12 3.2z" fill="#FFFFFF"/>
    </svg>
  `),
  'badge-excellent': svgDataUrl(`
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none">
      <path d="M12 3.5l2.2 6.3 6.3 2.2-6.3 2.2L12 20.5l-2.2-6.3-6.3-2.2 6.3-2.2L12 3.5z" fill="#FFFFFF"/>
    </svg>
  `),
  'badge-good': svgDataUrl(`
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none">
      <path d="M5.2 12.6l4.4 4.5 9.2-9.6" stroke="#FFFFFF" stroke-width="3.1" stroke-linecap="round" stroke-linejoin="round"/>
    </svg>
  `),
  // Brown open-book icon for «Предусмотрительный»!
  'badge-foresight': svgDataUrl(`
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none">
      <path d="M12 6.8C10.2 5.4 7.4 5 4.5 5.4v12.1c2.9-.4 5.7.1 7.5 1.5 1.8-1.4 4.6-1.9 7.5-1.5V5.4c-2.9-.4-5.7 0-7.5 1.4z" fill="#FFFBEB" stroke="#FFFFFF" stroke-width="1.4" stroke-linejoin="round"/>
      <path d="M12 6.8V19" stroke="#7C5229" stroke-width="1.8" stroke-linecap="round"/>
      <path d="M6.8 9.2h3M6.8 12.2h3M14.2 9.2h3M14.2 12.2h3" stroke="#9C6B3B" stroke-width="1.3" stroke-linecap="round"/>
    </svg>
  `),
  'badge-inaccuracy': svgDataUrl(`
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none">
      <path d="M5.5 8.5a2.6 2.6 0 1 1 4.4 1.9c-.9.7-1.8 1.2-1.8 2.6" stroke="#FFFFFF" stroke-width="2.6" stroke-linecap="round"/>
      <circle cx="8.1" cy="18" r="1.6" fill="#FFFFFF"/>
      <path d="M16.6 5.5v8.2" stroke="#FFFFFF" stroke-width="2.8" stroke-linecap="round"/>
      <circle cx="16.6" cy="18" r="1.6" fill="#FFFFFF"/>
    </svg>
  `),
  'badge-mistake': svgDataUrl(`
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none">
      <path d="M9 8.6a3.2 3.2 0 1 1 5.2 2.5c-1.1.8-2.2 1.5-2.2 3" stroke="#FFFFFF" stroke-width="2.9" stroke-linecap="round"/>
      <circle cx="12" cy="18.6" r="1.9" fill="#FFFFFF"/>
    </svg>
  `),
  'badge-blunder': svgDataUrl(`
    <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="none">
      <path d="M5.2 8.4a2.4 2.4 0 1 1 4 1.8c-.8.6-1.6 1.2-1.6 2.5M14.2 8.4a2.4 2.4 0 1 1 4 1.8c-.8.6-1.6 1.2-1.6 2.5" stroke="#FFFFFF" stroke-width="2.5" stroke-linecap="round"/>
      <circle cx="7.6" cy="17.8" r="1.6" fill="#FFFFFF"/>
      <circle cx="16.6" cy="17.8" r="1.6" fill="#FFFFFF"/>
    </svg>
  `),
};
