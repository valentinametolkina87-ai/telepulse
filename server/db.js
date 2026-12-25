import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { DatabaseSync } from 'node:sqlite';
import { DATA_DIR, UPLOADS_DIR } from './config.js';

fs.mkdirSync(DATA_DIR, { recursive: true });
fs.mkdirSync(UPLOADS_DIR, { recursive: true });

export const DB_PATH = path.join(DATA_DIR, 'telepulse.sqlite');
export const db = new DatabaseSync(DB_PATH);

db.exec('PRAGMA journal_mode = WAL;');
db.exec('PRAGMA foreign_keys = ON;');

export const AVATAR_COLORS = [
  '#2aabee',
  '#5d7ce6',
  '#8b5cf6',
  '#ec4899',
  '#f97316',
  '#10b981',
  '#06b6d4',
  '#eab308',
];

export function uid(prefix = '') {
  return prefix ? `${prefix}_${crypto.randomUUID()}` : crypto.randomUUID();
}

export function pickColor(seed = '') {
  let hash = 0;
  for (let i = 0; i < seed.length; i += 1) {
    hash = (hash * 31 + seed.charCodeAt(i)) >>> 0;
  }
  return AVATAR_COLORS[hash % AVATAR_COLORS.length];
}

export function initSchema() {
  db.exec(`
    CREATE TABLE IF NOT EXISTS users (
      id TEXT PRIMARY KEY,
      google_id TEXT UNIQUE,
      email TEXT UNIQUE NOT NULL,
      name TEXT NOT NULL,
      username TEXT UNIQUE,
      bio TEXT DEFAULT '',
      avatar_url TEXT,
      avatar_color TEXT NOT NULL,
      is_demo INTEGER DEFAULT 0,
      last_seen INTEGER NOT NULL,
      created_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS chats (
      id TEXT PRIMARY KEY,
      type TEXT NOT NULL CHECK(type IN ('saved', 'direct', 'group')),
      title TEXT,
      description TEXT DEFAULT '',
      avatar_url TEXT,
      avatar_color TEXT NOT NULL,
      created_by TEXT REFERENCES users(id),
      pinned_message_id TEXT,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );

    CREATE TABLE IF NOT EXISTS chat_members (
      chat_id TEXT NOT NULL REFERENCES chats(id) ON DELETE CASCADE,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      role TEXT NOT NULL DEFAULT 'member' CHECK(role IN ('owner', 'admin', 'member')),
      is_pinned INTEGER DEFAULT 0,
      is_muted INTEGER DEFAULT 0,
      last_read_at INTEGER DEFAULT 0,
      joined_at INTEGER NOT NULL,
      PRIMARY KEY (chat_id, user_id)
    );

    CREATE TABLE IF NOT EXISTS messages (
      id TEXT PRIMARY KEY,
      chat_id TEXT NOT NULL REFERENCES chats(id) ON DELETE CASCADE,
      sender_id TEXT NOT NULL REFERENCES users(id),
      type TEXT NOT NULL DEFAULT 'text' CHECK(type IN ('text', 'image', 'file', 'voice', 'system')),
      text TEXT DEFAULT '',
      attachment_url TEXT,
      attachment_name TEXT,
      attachment_size INTEGER,
      attachment_mime TEXT,
      duration_sec REAL,
      reply_to_id TEXT,
      forwarded_from_name TEXT,
      is_edited INTEGER DEFAULT 0,
      deleted_for_all INTEGER DEFAULT 0,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    );

    CREATE INDEX IF NOT EXISTS idx_messages_chat_time ON messages(chat_id, created_at);

    CREATE TABLE IF NOT EXISTS message_hidden (
      message_id TEXT NOT NULL REFERENCES messages(id) ON DELETE CASCADE,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      PRIMARY KEY (message_id, user_id)
    );

    CREATE TABLE IF NOT EXISTS reactions (
      message_id TEXT NOT NULL REFERENCES messages(id) ON DELETE CASCADE,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      emoji TEXT NOT NULL,
      created_at INTEGER NOT NULL,
      PRIMARY KEY (message_id, user_id, emoji)
    );

    CREATE TABLE IF NOT EXISTS folders (
      id TEXT PRIMARY KEY,
      user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      name TEXT NOT NULL,
      chat_ids_json TEXT NOT NULL DEFAULT '[]',
      sort_order INTEGER NOT NULL DEFAULT 0,
      created_at INTEGER NOT NULL
    );
  `);
}

export function sanitizeUser(row) {
  if (!row) return null;
  return {
    id: row.id,
    email: row.email,
    name: row.name,
    username: row.username || '',
    bio: row.bio || '',
    avatarUrl: row.avatar_url || null,
    avatarColor: row.avatar_color,
    isDemo: Boolean(row.is_demo),
    lastSeen: row.last_seen,
    createdAt: row.created_at,
  };
}

export function makeUniqueUsername(base) {
  const clean = (base || 'user')
    .toLowerCase()
    .replace(/[^a-z0-9_]/g, '')
    .slice(0, 20) || 'user';
  let candidate = clean;
  let n = 1;
  while (db.prepare('SELECT 1 FROM users WHERE username = ?').get(candidate)) {
    candidate = `${clean}${n}`;
    n += 1;
  }
  return candidate;
}

export function ensureSavedChat(userId) {
  const existing = db
    .prepare(
      `SELECT c.id FROM chats c
       JOIN chat_members m ON m.chat_id = c.id
       WHERE c.type = 'saved' AND m.user_id = ?
       LIMIT 1`
    )
    .get(userId);
  if (existing) return existing.id;

  const now = Date.now();
  const chatId = uid('saved');
  db.prepare(
    `INSERT INTO chats (id, type, title, description, avatar_color, created_by, created_at, updated_at)
     VALUES (?, 'saved', 'Избранное', 'Личные заметки, ссылки и файлы', '#2aabee', ?, ?, ?)`
  ).run(chatId, userId, now, now);
  db.prepare(
    `INSERT INTO chat_members (chat_id, user_id, role, is_pinned, last_read_at, joined_at)
     VALUES (?, ?, 'owner', 1, ?, ?)`
  ).run(chatId, userId, now, now);
  db.prepare(
    `INSERT INTO messages (id, chat_id, sender_id, type, text, created_at, updated_at)
     VALUES (?, ?, ?, 'text', ?, ?, ?)`
  ).run(
    uid('msg'),
    chatId,
    userId,
    '📌 Это ваше «Избранное» — сохраняйте сюда заметки, ссылки, фото, файлы и голосовые.',
    now,
    now
  );
  return chatId;
}

export function findDirectChat(userA, userB) {
  const row = db
    .prepare(
      `SELECT c.id FROM chats c
       JOIN chat_members m1 ON m1.chat_id = c.id AND m1.user_id = ?
       JOIN chat_members m2 ON m2.chat_id = c.id AND m2.user_id = ?
       WHERE c.type = 'direct'
       LIMIT 1`
    )
    .get(userA, userB);
  return row ? row.id : null;
}

export function createDirectChat(userA, userB) {
  const existing = findDirectChat(userA, userB);
  if (existing) return existing;
  const now = Date.now();
  const chatId = uid('dm');
  db.prepare(
    `INSERT INTO chats (id, type, avatar_color, created_by, created_at, updated_at)
     VALUES (?, 'direct', ?, ?, ?, ?)`
  ).run(chatId, pickColor(chatId), userA, now, now);
  const insertMember = db.prepare(
    `INSERT INTO chat_members (chat_id, user_id, role, last_read_at, joined_at)
     VALUES (?, ?, 'member', 0, ?)`
  );
  insertMember.run(chatId, userA, now);
  insertMember.run(chatId, userB, now);
  return chatId;
}

export function seedDemoContactsAndData() {
  const contacts = [
    {
      id: 'demo_alice',
      email: 'alice@telepulse.local',
      name: 'Алиса Смирнова',
      username: 'alice_sm',
      bio: 'UX/UI дизайнер 🎨 Люблю минимализм и кофе',
      avatar_color: '#ec4899',
    },
    {
      id: 'demo_max',
      email: 'max@telepulse.local',
      name: 'Максим Орлов',
      username: 'max_dev',
      bio: 'Fullstack разработчик • Node.js & React',
      avatar_color: '#5d7ce6',
    },
    {
      id: 'demo_daria',
      email: 'daria@telepulse.local',
      name: 'Дарья Волкова',
      username: 'daria_v',
      bio: 'Проджект-менеджер. Всё по полочкам ✨',
      avatar_color: '#10b981',
    },
  ];

  const now = Date.now();
  const upsert = db.prepare(
    `INSERT OR IGNORE INTO users (id, email, name, username, bio, avatar_color, is_demo, last_seen, created_at)
     VALUES (?, ?, ?, ?, ?, ?, 1, ?, ?)`
  );
  for (const c of contacts) {
    upsert.run(c.id, c.email, c.name, c.username, c.bio, c.avatar_color, now - 1000 * 60 * 5, now);
  }
}

export function provisionStarterChatsForUser(userId) {
  ensureSavedChat(userId);

  // Skip duplicating demo chats if user already has chats besides saved
  const nonSavedCount = db
    .prepare(
      `SELECT COUNT(*) AS cnt FROM chats c
       JOIN chat_members m ON m.chat_id = c.id
       WHERE m.user_id = ? AND c.type != 'saved'`
    )
    .get(userId).cnt;

  if (nonSavedCount > 0) return;

  seedDemoContactsAndData();
  const now = Date.now();
  const min = 60 * 1000;

  // 1. Direct chat with Alice
  const aliceChatId = createDirectChat(userId, 'demo_alice');
  const m1 = uid('msg');
  const m2 = uid('msg');
  db.prepare(
    `INSERT INTO messages (id, chat_id, sender_id, type, text, created_at, updated_at)
     VALUES (?, ?, 'demo_alice', 'text', ?, ?, ?)`
  ).run(m1, aliceChatId, 'Привет! Добро пожаловать в TelePulse 👋', now - 42 * min, now - 42 * min);
  db.prepare(
    `INSERT INTO messages (id, chat_id, sender_id, type, text, reply_to_id, created_at, updated_at)
     VALUES (?, ?, 'demo_alice', 'text', ?, ?, ?, ?)`
  ).run(
    m2,
    aliceChatId,
    'Попробуй ответить на сообщение, поставить реакцию, записать голосовое или отправить картинку!',
    m1,
    now - 40 * min,
    now - 40 * min
  );
  db.prepare(
    `INSERT OR IGNORE INTO reactions (message_id, user_id, emoji, created_at)
     VALUES (?, 'demo_alice', '🔥', ?)`
  ).run(m2, now - 39 * min);
  db.prepare(`UPDATE chats SET updated_at = ? WHERE id = ?`).run(now - 40 * min, aliceChatId);

  // 2. Demo group chat
  const groupId = uid('grp');
  db.prepare(
    `INSERT INTO chats (id, type, title, description, avatar_color, created_by, created_at, updated_at)
     VALUES (?, 'group', 'Команда проекта 🚀', 'Обсуждаем идеи, дизайн и релизы TelePulse', '#8b5cf6', ?, ?, ?)`
  ).run(groupId, 'demo_daria', now - 120 * min, now - 12 * min);

  const insertMember = db.prepare(
    `INSERT INTO chat_members (chat_id, user_id, role, is_pinned, last_read_at, joined_at)
     VALUES (?, ?, ?, ?, 0, ?)`
  );
  insertMember.run(groupId, 'demo_daria', 'owner', 0, now - 120 * min);
  insertMember.run(groupId, 'demo_max', 'admin', 0, now - 120 * min);
  insertMember.run(groupId, 'demo_alice', 'member', 0, now - 120 * min);
  insertMember.run(groupId, userId, 'admin', 0, now - 120 * min);

  const g1 = uid('msg');
  const g2 = uid('msg');
  const g3 = uid('msg');
  db.prepare(
    `INSERT INTO messages (id, chat_id, sender_id, type, text, created_at, updated_at)
     VALUES (?, ?, 'demo_daria', 'text', ?, ?, ?)`
  ).run(
    g1,
    groupId,
    '📌 Важно: вход через Google настраивается в файле .env (см. README.md). Без ключей работает демо-вход.',
    now - 90 * min,
    now - 90 * min
  );
  db.prepare(
    `INSERT INTO messages (id, chat_id, sender_id, type, text, created_at, updated_at)
     VALUES (?, ?, 'demo_max', 'text', ?, ?, ?)`
  ).run(
    g2,
    groupId,
    'Откройте второе окно в режиме инкогнито, войдите под другим аккаунтом — и сообщения полетят в реальном времени через Socket.io ⚡',
    now - 25 * min,
    now - 25 * min
  );
  db.prepare(
    `INSERT INTO messages (id, chat_id, sender_id, type, text, reply_to_id, created_at, updated_at)
     VALUES (?, ?, 'demo_alice', 'text', ?, ?, ?, ?)`
  ).run(g3, groupId, 'И тёмную тему не забудьте проверить в настройках! 🌙', g2, now - 12 * min, now - 12 * min);
  db.prepare(`UPDATE chats SET pinned_message_id = ?, updated_at = ? WHERE id = ?`).run(g1, now - 12 * min, groupId);
  db.prepare(
    `INSERT OR IGNORE INTO reactions (message_id, user_id, emoji, created_at)
     VALUES (?, 'demo_daria', '👍', ?), (?, 'demo_alice', '❤️', ?)`
  ).run(g2, now - 20 * min, g2, now - 19 * min);
}

export function getMessageReactions(messageId) {
  const rows = db
    .prepare(`SELECT emoji, user_id FROM reactions WHERE message_id = ? ORDER BY created_at ASC`)
    .all(messageId);
  const map = new Map();
  for (const r of rows) {
    if (!map.has(r.emoji)) map.set(r.emoji, []);
    map.get(r.emoji).push(r.user_id);
  }
  return Array.from(map.entries()).map(([emoji, userIds]) => ({
    emoji,
    count: userIds.length,
    userIds,
  }));
}

export function formatMessage(row) {
  if (!row) return null;
  const sender = db.prepare(`SELECT id, name, username, avatar_url, avatar_color FROM users WHERE id = ?`).get(row.sender_id);
  let replyTo = null;
  if (row.reply_to_id) {
    const ref = db
      .prepare(`SELECT id, sender_id, type, text, attachment_name, deleted_for_all FROM messages WHERE id = ?`)
      .get(row.reply_to_id);
    if (ref) {
      const refSender = db.prepare(`SELECT name FROM users WHERE id = ?`).get(ref.sender_id);
      replyTo = {
        id: ref.id,
        senderName: refSender?.name || 'Пользователь',
        type: ref.type,
        text: ref.deleted_for_all
          ? 'Сообщение удалено'
          : ref.text || (ref.type === 'image' ? '📷 Фото' : ref.type === 'voice' ? '🎤 Голосовое сообщение' : `📎 ${ref.attachment_name || 'Файл'}`),
      };
    }
  }
  return {
    id: row.id,
    chatId: row.chat_id,
    senderId: row.sender_id,
    sender: sender
      ? {
          id: sender.id,
          name: sender.name,
          username: sender.username || '',
          avatarUrl: sender.avatar_url || null,
          avatarColor: sender.avatar_color,
        }
      : { id: row.sender_id, name: 'Пользователь', username: '', avatarUrl: null, avatarColor: '#2aabee' },
    type: row.type,
    text: row.deleted_for_all ? '' : row.text || '',
    attachmentUrl: row.deleted_for_all ? null : row.attachment_url || null,
    attachmentName: row.deleted_for_all ? null : row.attachment_name || null,
    attachmentSize: row.deleted_for_all ? null : row.attachment_size || null,
    attachmentMime: row.deleted_for_all ? null : row.attachment_mime || null,
    durationSec: row.deleted_for_all ? null : row.duration_sec ?? null,
    replyToId: row.reply_to_id || null,
    replyTo,
    forwardedFromName: row.forwarded_from_name || null,
    isEdited: Boolean(row.is_edited),
    deletedForAll: Boolean(row.deleted_for_all),
    reactions: row.deleted_for_all ? [] : getMessageReactions(row.id),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export function getChatMembers(chatId) {
  const rows = db
    .prepare(
      `SELECT u.*, m.role, m.is_pinned, m.is_muted, m.last_read_at, m.joined_at
       FROM chat_members m
       JOIN users u ON u.id = m.user_id
       WHERE m.chat_id = ?
       ORDER BY m.role = 'owner' DESC, m.role = 'admin' DESC, u.name ASC`
    )
    .all(chatId);
  return rows.map((r) => ({
    ...sanitizeUser(r),
    role: r.role,
    lastReadAt: r.last_read_at,
    joinedAt: r.joined_at,
  }));
}

export function getChatSummaryForUser(chatId, userId, onlineUserIds = new Set()) {
  const row = db
    .prepare(
      `SELECT c.*, m.role, m.is_pinned, m.is_muted, m.last_read_at
       FROM chats c
       JOIN chat_members m ON m.chat_id = c.id AND m.user_id = ?
       WHERE c.id = ?`
    )
    .get(userId, chatId);
  if (!row) return null;

  const members = getChatMembers(chatId);
  const peer = row.type === 'direct' ? members.find((m) => m.id !== userId) || null : null;

  const lastMsgRow = db
    .prepare(
      `SELECT msg.* FROM messages msg
       LEFT JOIN message_hidden mh ON mh.message_id = msg.id AND mh.user_id = ?
       WHERE msg.chat_id = ? AND mh.user_id IS NULL
       ORDER BY msg.created_at DESC
       LIMIT 1`
    )
    .get(userId, chatId);

  const unreadCount = db
    .prepare(
      `SELECT COUNT(*) AS cnt FROM messages msg
       LEFT JOIN message_hidden mh ON mh.message_id = msg.id AND mh.user_id = ?
       WHERE msg.chat_id = ?
         AND msg.sender_id != ?
         AND msg.created_at > ?
         AND mh.user_id IS NULL
         AND msg.deleted_for_all = 0`
    )
    .get(userId, chatId, userId, row.last_read_at || 0).cnt;

  let pinnedMessage = null;
  if (row.pinned_message_id) {
    const pm = db.prepare(`SELECT * FROM messages WHERE id = ? AND deleted_for_all = 0`).get(row.pinned_message_id);
    if (pm) pinnedMessage = formatMessage(pm);
  }

  const title = row.type === 'saved' ? 'Избранное' : row.type === 'direct' ? peer?.name || 'Чат' : row.title || 'Группа';
  const avatarUrl = row.type === 'direct' ? peer?.avatarUrl || null : row.avatar_url || null;
  const avatarColor = row.type === 'direct' ? peer?.avatarColor || row.avatar_color : row.avatar_color;
  const peerOnline = peer ? onlineUserIds.has(peer.id) : false;
  const peerLastReadAt =
    row.type === 'direct'
      ? peer?.lastReadAt || 0
      : Math.max(0, ...members.filter((m) => m.id !== userId).map((m) => m.lastReadAt || 0));

  return {
    id: row.id,
    type: row.type,
    title,
    description: row.type === 'direct' ? peer?.bio || '' : row.description || '',
    avatarUrl,
    avatarColor,
    role: row.role,
    isPinned: Boolean(row.is_pinned),
    isMuted: Boolean(row.is_muted),
    lastReadAt: row.last_read_at || 0,
    peerLastReadAt,
    peer: peer
      ? {
          ...peer,
          isOnline: peerOnline,
        }
      : null,
    memberCount: members.length,
    members: members.map((m) => ({ ...m, isOnline: onlineUserIds.has(m.id) })),
    onlineCount: members.filter((m) => onlineUserIds.has(m.id)).length,
    unreadCount,
    lastMessage: formatMessage(lastMsgRow),
    pinnedMessage,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}
