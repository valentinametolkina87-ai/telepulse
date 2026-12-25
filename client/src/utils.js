export function getInitials(name = '?') {
  const parts = String(name).trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[1][0]).toUpperCase();
}

export function formatTime(ts) {
  if (!ts) return '';
  const d = new Date(ts);
  return d.toLocaleTimeString('ru-RU', { hour: '2-digit', minute: '2-digit' });
}

export function formatChatListTime(ts) {
  if (!ts) return '';
  const d = new Date(ts);
  const now = new Date();
  const sameDay = d.toDateString() === now.toDateString();
  if (sameDay) return formatTime(ts);
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (d.toDateString() === yesterday.toDateString()) return 'Вчера';
  const diffDays = Math.floor((now - d) / (1000 * 60 * 60 * 24));
  if (diffDays < 7) {
    return d.toLocaleDateString('ru-RU', { weekday: 'short' });
  }
  return d.toLocaleDateString('ru-RU', { day: '2-digit', month: '2-digit', year: '2-digit' });
}

export function formatDaySeparator(ts) {
  const d = new Date(ts);
  const now = new Date();
  if (d.toDateString() === now.toDateString()) return 'Сегодня';
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (d.toDateString() === yesterday.toDateString()) return 'Вчера';
  return d.toLocaleDateString('ru-RU', {
    day: 'numeric',
    month: 'long',
    year: d.getFullYear() !== now.getFullYear() ? 'numeric' : undefined,
  });
}

export function formatLastSeen(ts, isOnline) {
  if (isOnline) return 'в сети';
  if (!ts) return 'был(а) недавно';
  const d = new Date(ts);
  const now = new Date();
  const diffMin = Math.floor((now - d) / 60000);
  if (diffMin < 1) return 'был(а) только что';
  if (diffMin < 60) return `был(а) ${diffMin} мин. назад`;
  if (d.toDateString() === now.toDateString()) return `был(а) в ${formatTime(ts)}`;
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (d.toDateString() === yesterday.toDateString()) return `был(а) вчера в ${formatTime(ts)}`;
  return `был(а) ${d.toLocaleDateString('ru-RU', { day: 'numeric', month: 'short' })}`;
}

export function formatFileSize(bytes) {
  if (!bytes && bytes !== 0) return '';
  if (bytes < 1024) return `${bytes} Б`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} КБ`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} МБ`;
}

export function formatDuration(sec) {
  if (!sec || !Number.isFinite(sec)) return '0:00';
  const total = Math.max(0, Math.round(sec));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

export function getMessagePreview(msg) {
  if (!msg) return 'Нет сообщений';
  if (msg.deletedForAll) return 'Сообщение удалено';
  if (msg.type === 'image') return msg.text ? `📷 ${msg.text}` : '📷 Фото';
  if (msg.type === 'voice') return `🎤 Голосовое (${formatDuration(msg.durationSec)})`;
  if (msg.type === 'file') return `📎 ${msg.attachmentName || 'Файл'}`;
  return msg.text || '';
}

export function pluralize(n, one, few, many) {
  const mod10 = n % 10;
  const mod100 = n % 100;
  if (mod10 === 1 && mod100 !== 11) return `${n} ${one}`;
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 10 || mod100 >= 20)) return `${n} ${few}`;
  return `${n} ${many}`;
}

export function playNotifySound() {
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(660, ctx.currentTime);
    osc.frequency.exponentialRampToValueAtTime(880, ctx.currentTime + 0.08);
    gain.gain.setValueAtTime(0.06, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.22);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.23);
  } catch {
    // ignore autoplay restriction
  }
}

export const QUICK_REACTIONS = ['❤️', '👍', '🔥', '😂', '😮', '😢', '👏'];

export const EMOJI_GROUPS = [
  {
    name: 'Частые',
    emojis: ['😀', '😂', '🥹', '😍', '🥰', '😎', '🤔', '😭', '😡', '👍', '👎', '❤️', '🔥', '✨', '🎉', '🙏', '👏', '💯', '🚀', '⚡', '🤝', '👀', '😴', '🤯'],
  },
  {
    name: 'Эмоции',
    emojis: ['😊', '😇', '🙂', '🙃', '😉', '😌', '😘', '😋', '😜', '🤪', '🤨', '🧐', '🤓', '🥳', '😏', '😒', '😔', '😕', '😫', '🥺', '😤', '😱', '🤗', '🤭'],
  },
  {
    name: 'Жесты',
    emojis: ['👋', '🤚', '✋', '👌', '✌️', '🤞', '🤟', '🤘', '🤙', '👈', '👉', '👆', '👇', '☝️', '💪', '🙌', '🫶', '🤲', '✍️', '🫡', '🫶', '🖤', '💙', '💚'],
  },
  {
    name: 'Предметы',
    emojis: ['📌', '📎', '📁', '💻', '📱', '🎧', '🎤', '📷', '🎥', '☕', '🍕', '🍔', '🎵', '⚽', '🏆', '💡', '🔑', '🔒', '🌙', '☀️', '⭐', '🌈', '🎁', '💎'],
  },
];
