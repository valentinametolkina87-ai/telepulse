import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import crypto from 'node:crypto';
import express from 'express';
import cookieParser from 'cookie-parser';
import multer from 'multer';
import { Server } from 'socket.io';
import {
  ALLOW_DEMO_AUTH,
  APP_URL,
  GOOGLE_OAUTH_ENABLED,
  GOOGLE_REDIRECT_URI,
  MAX_UPLOAD_BYTES,
  PORT,
  PUBLIC_DIR,
  SESSION_COOKIE,
  UPLOADS_DIR,
} from './config.js';
import {
  buildGoogleAuthUrl,
  clearSessionCookie,
  exchangeGoogleCode,
  parseCookieHeader,
  setSessionCookie,
  verifySessionToken,
} from './auth.js';
import {
  createDirectChat,
  db,
  ensureSavedChat,
  formatMessage,
  getChatSummaryForUser,
  initSchema,
  makeUniqueUsername,
  pickColor,
  provisionStarterChatsForUser,
  sanitizeUser,
  seedDemoContactsAndData,
  uid,
} from './db.js';

initSchema();
seedDemoContactsAndData();
fs.mkdirSync(UPLOADS_DIR, { recursive: true });

const app = express();
app.set('trust proxy', 1);
const server = http.createServer(app);
const io = new Server(server, {
  cors: { origin: true, credentials: true },
  maxHttpBufferSize: MAX_UPLOAD_BYTES,
});

app.use(express.json({ limit: '2mb' }));
app.use(cookieParser());

// Track online users (supports multiple tabs per user)
const userSockets = new Map(); // userId -> Set<socketId>

function getOnlineUserIds() {
  return new Set(userSockets.keys());
}

function isUserOnline(userId) {
  return userSockets.has(userId) && userSockets.get(userId).size > 0;
}

function getChatMemberIds(chatId) {
  return db.prepare(`SELECT user_id FROM chat_members WHERE chat_id = ?`).all(chatId).map((r) => r.user_id);
}

function isChatMember(chatId, userId) {
  return Boolean(db.prepare(`SELECT 1 FROM chat_members WHERE chat_id = ? AND user_id = ?`).get(chatId, userId));
}

function emitToUsers(userIds, event, payload) {
  for (const userId of userIds) {
    io.to(`user:${userId}`).emit(event, payload);
  }
}

function emitChatUpdated(chatId, targetUserIds = null) {
  const memberIds = targetUserIds || getChatMemberIds(chatId);
  const online = getOnlineUserIds();
  for (const userId of memberIds) {
    const summary = getChatSummaryForUser(chatId, userId, online);
    if (summary) {
      io.to(`user:${userId}`).emit('chat:updated', summary);
    }
  }
}

// Auth helper middleware
function getAuthenticatedUser(req) {
  const token = req.cookies?.[SESSION_COOKIE];
  const userId = verifySessionToken(token);
  if (!userId) return null;
  const row = db.prepare(`SELECT * FROM users WHERE id = ?`).get(userId);
  return row || null;
}

function requireAuth(req, res, next) {
  const user = getAuthenticatedUser(req);
  if (!user) return res.status(401).json({ error: 'Требуется авторизация' });
  req.user = user;
  next();
}

// File uploads
const storage = multer.diskStorage({
  destination: (_req, _file, cb) => cb(null, UPLOADS_DIR),
  filename: (_req, file, cb) => {
    const rawExt = path.extname(file.originalname || '').toLowerCase().replace(/[^a-z0-9.]/g, '').slice(0, 12);
    cb(null, `${Date.now()}-${crypto.randomBytes(6).toString('hex')}${rawExt}`);
  },
});

const upload = multer({
  storage,
  limits: { fileSize: MAX_UPLOAD_BYTES },
});

// Serve uploads safely with nosniff
app.use(
  '/uploads',
  (_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    next();
  },
  express.static(UPLOADS_DIR)
);

// ----------------- HEALTH CHECK -----------------
app.get('/api/health', (_req, res) => {
  res.json({ ok: true, uptime: Math.round(process.uptime()) });
});

// ----------------- AUTH ROUTES -----------------
app.get('/api/auth/config', (_req, res) => {
  res.json({
    googleEnabled: GOOGLE_OAUTH_ENABLED,
    allowDemoAuth: ALLOW_DEMO_AUTH,
    redirectUri: GOOGLE_REDIRECT_URI,
    appUrl: APP_URL,
  });
});

app.get('/api/auth/me', (req, res) => {
  const user = getAuthenticatedUser(req);
  if (!user) return res.status(401).json({ error: 'Не авторизован' });
  res.json({ user: sanitizeUser(user) });
});

app.get('/api/auth/google', (_req, res) => {
  const url = buildGoogleAuthUrl(res);
  if (!url) {
    return res.redirect('/?authError=google_not_configured');
  }
  return res.redirect(url);
});

app.get('/api/auth/google/callback', async (req, res) => {
  try {
    const { code, state, error } = req.query;
    if (error) return res.redirect(`/?authError=${encodeURIComponent(String(error))}`);
    if (!code) return res.redirect('/?authError=missing_code');

    const profile = await exchangeGoogleCode(req, res, String(code), String(state || ''));
    const now = Date.now();

    let user =
      db.prepare(`SELECT * FROM users WHERE google_id = ?`).get(profile.googleId) ||
      db.prepare(`SELECT * FROM users WHERE email = ?`).get(profile.email);

    if (user) {
      db.prepare(
        `UPDATE users SET google_id = ?, name = COALESCE(?, name), avatar_url = COALESCE(?, avatar_url), last_seen = ?, is_demo = 0 WHERE id = ?`
      ).run(profile.googleId, profile.name, profile.avatarUrl, now, user.id);
      user = db.prepare(`SELECT * FROM users WHERE id = ?`).get(user.id);
    } else {
      const id = uid('u');
      const username = makeUniqueUsername(profile.email.split('@')[0]);
      db.prepare(
        `INSERT INTO users (id, google_id, email, name, username, bio, avatar_url, avatar_color, is_demo, last_seen, created_at)
         VALUES (?, ?, ?, ?, ?, '', ?, ?, 0, ?, ?)`
      ).run(id, profile.googleId, profile.email, profile.name, username, profile.avatarUrl, pickColor(profile.email), now, now);
      user = db.prepare(`SELECT * FROM users WHERE id = ?`).get(id);
    }

    provisionStarterChatsForUser(user.id);
    setSessionCookie(res, user.id);
    return res.redirect('/');
  } catch (err) {
    console.error('[Google OAuth Error]', err);
    return res.redirect(`/?authError=${encodeURIComponent(err.message || 'oauth_failed')}`);
  }
});

app.post('/api/auth/demo', (req, res) => {
  if (!ALLOW_DEMO_AUTH) {
    return res.status(403).json({ error: 'Демо-вход отключён. Используйте Google.' });
  }
  const rawName = String(req.body?.name || '').trim().slice(0, 60);
  const rawEmail = String(req.body?.email || '').trim().toLowerCase().slice(0, 120);
  if (!rawName && !rawEmail) {
    return res.status(400).json({ error: 'Введите имя или email' });
  }

  const email = rawEmail && rawEmail.includes('@') ? rawEmail : `${makeUniqueUsername(rawName)}@demo.local`;
  const name = rawName || email.split('@')[0];
  const now = Date.now();

  let user = db.prepare(`SELECT * FROM users WHERE email = ?`).get(email);
  if (user) {
    db.prepare(`UPDATE users SET last_seen = ? WHERE id = ?`).run(now, user.id);
  } else {
    const id = uid('u');
    const username = makeUniqueUsername(email.split('@')[0]);
    db.prepare(
      `INSERT INTO users (id, email, name, username, bio, avatar_color, is_demo, last_seen, created_at)
       VALUES (?, ?, ?, ?, 'Привет! Я пользуюсь TelePulse', ?, 1, ?, ?)`
    ).run(id, email, name, username, pickColor(email), now, now);
    user = db.prepare(`SELECT * FROM users WHERE id = ?`).get(id);
  }

  provisionStarterChatsForUser(user.id);
  setSessionCookie(res, user.id);
  res.json({ user: sanitizeUser(user) });
});

app.post('/api/auth/logout', (_req, res) => {
  clearSessionCookie(res);
  res.json({ ok: true });
});

// ----------------- USERS ROUTES -----------------
app.get('/api/users', requireAuth, (req, res) => {
  const q = String(req.query.q || '').trim().toLowerCase();
  const rows = q
    ? db
        .prepare(
          `SELECT * FROM users
           WHERE id != ? AND (LOWER(name) LIKE ? OR LOWER(COALESCE(username,'')) LIKE ? OR LOWER(email) LIKE ?)
           ORDER BY name ASC LIMIT 50`
        )
        .all(req.user.id, `%${q}%`, `%${q}%`, `%${q}%`)
    : db.prepare(`SELECT * FROM users WHERE id != ? ORDER BY is_demo ASC, last_seen DESC LIMIT 50`).all(req.user.id);

  const online = getOnlineUserIds();
  res.json({
    users: rows.map((r) => ({ ...sanitizeUser(r), isOnline: online.has(r.id) })),
  });
});

app.patch('/api/users/me', requireAuth, (req, res) => {
  const name = req.body?.name !== undefined ? String(req.body.name).trim().slice(0, 60) : req.user.name;
  if (!name) return res.status(400).json({ error: 'Имя не может быть пустым' });

  const bio = req.body?.bio !== undefined ? String(req.body.bio).trim().slice(0, 180) : req.user.bio || '';
  const avatarUrl =
    req.body?.avatarUrl !== undefined ? (req.body.avatarUrl ? String(req.body.avatarUrl) : null) : req.user.avatar_url;
  let username = req.user.username;

  if (req.body?.username !== undefined) {
    const cleaned = String(req.body.username).trim().toLowerCase().replace(/^@/, '').replace(/[^a-z0-9_]/g, '').slice(0, 24);
    if (cleaned && cleaned !== req.user.username) {
      const taken = db.prepare(`SELECT 1 FROM users WHERE username = ? AND id != ?`).get(cleaned, req.user.id);
      if (taken) return res.status(409).json({ error: 'Этот @username уже занят' });
      username = cleaned;
    } else if (!cleaned) {
      username = null;
    }
  }

  db.prepare(`UPDATE users SET name = ?, username = ?, bio = ?, avatar_url = ? WHERE id = ?`).run(
    name,
    username,
    bio,
    avatarUrl,
    req.user.id
  );
  const updated = sanitizeUser(db.prepare(`SELECT * FROM users WHERE id = ?`).get(req.user.id));

  // Notify chats where user is a member
  const chatIds = db.prepare(`SELECT chat_id FROM chat_members WHERE user_id = ?`).all(req.user.id).map((r) => r.chat_id);
  for (const cid of chatIds) emitChatUpdated(cid);

  res.json({ user: updated });
});

// ----------------- UPLOAD ROUTE -----------------
app.post('/api/upload', requireAuth, upload.single('file'), (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'Файл не получен' });

  const mime = req.file.mimetype || 'application/octet-stream';
  let originalName = req.file.originalname || req.file.filename;
  try {
    // Fix UTF-8 filenames mangled as latin1 by multer/busboy
    originalName = Buffer.from(originalName, 'latin1').toString('utf8');
  } catch {
    // keep original
  }

  let kind = 'file';
  if (req.body?.kind === 'voice' || mime.startsWith('audio/')) kind = 'voice';
  else if (mime.startsWith('image/')) kind = 'image';

  res.json({
    url: `/uploads/${req.file.filename}`,
    name: originalName,
    size: req.file.size,
    mime,
    kind,
  });
});

// ----------------- FOLDER ROUTES -----------------
app.get('/api/folders', requireAuth, (req, res) => {
  const rows = db.prepare(`SELECT * FROM folders WHERE user_id = ? ORDER BY sort_order ASC, created_at ASC`).all(req.user.id);
  res.json({
    folders: rows.map((r) => ({
      id: r.id,
      name: r.name,
      chatIds: JSON.parse(r.chat_ids_json || '[]'),
      sortOrder: r.sort_order,
    })),
  });
});

app.post('/api/folders', requireAuth, (req, res) => {
  const name = String(req.body?.name || '').trim().slice(0, 24);
  const chatIds = Array.isArray(req.body?.chatIds) ? req.body.chatIds.map(String) : [];
  if (!name) return res.status(400).json({ error: 'Введите название папки' });
  const id = uid('fld');
  const now = Date.now();
  const maxOrder = db.prepare(`SELECT COALESCE(MAX(sort_order), 0) AS m FROM folders WHERE user_id = ?`).get(req.user.id).m;
  db.prepare(`INSERT INTO folders (id, user_id, name, chat_ids_json, sort_order, created_at) VALUES (?, ?, ?, ?, ?, ?)`).run(
    id,
    req.user.id,
    name,
    JSON.stringify(chatIds),
    maxOrder + 1,
    now
  );
  res.json({ folder: { id, name, chatIds, sortOrder: maxOrder + 1 } });
});

app.patch('/api/folders/:id', requireAuth, (req, res) => {
  const row = db.prepare(`SELECT * FROM folders WHERE id = ? AND user_id = ?`).get(req.params.id, req.user.id);
  if (!row) return res.status(404).json({ error: 'Папка не найдена' });
  const name = req.body?.name !== undefined ? String(req.body.name).trim().slice(0, 24) : row.name;
  const chatIds = Array.isArray(req.body?.chatIds) ? req.body.chatIds.map(String) : JSON.parse(row.chat_ids_json || '[]');
  db.prepare(`UPDATE folders SET name = ?, chat_ids_json = ? WHERE id = ?`).run(name, JSON.stringify(chatIds), row.id);
  res.json({ folder: { id: row.id, name, chatIds, sortOrder: row.sort_order } });
});

app.delete('/api/folders/:id', requireAuth, (req, res) => {
  db.prepare(`DELETE FROM folders WHERE id = ? AND user_id = ?`).run(req.params.id, req.user.id);
  res.json({ ok: true });
});

// ----------------- CHAT ROUTES -----------------
app.get('/api/chats', requireAuth, (req, res) => {
  ensureSavedChat(req.user.id);
  const rows = db.prepare(`SELECT chat_id FROM chat_members WHERE user_id = ?`).all(req.user.id);
  const online = getOnlineUserIds();
  const chats = rows
    .map((r) => getChatSummaryForUser(r.chat_id, req.user.id, online))
    .filter(Boolean)
    .sort((a, b) => {
      if (a.isPinned !== b.isPinned) return a.isPinned ? -1 : 1;
      const aTime = a.lastMessage?.createdAt || a.updatedAt || 0;
      const bTime = b.lastMessage?.createdAt || b.updatedAt || 0;
      return bTime - aTime;
    });
  res.json({ chats });
});

app.post('/api/chats/direct', requireAuth, (req, res) => {
  const peerId = String(req.body?.peerId || '');
  if (!peerId) return res.status(400).json({ error: 'Не указан пользователь' });
  if (peerId === req.user.id) {
    const savedId = ensureSavedChat(req.user.id);
    return res.json({ chat: getChatSummaryForUser(savedId, req.user.id, getOnlineUserIds()) });
  }
  const peer = db.prepare(`SELECT id FROM users WHERE id = ?`).get(peerId);
  if (!peer) return res.status(404).json({ error: 'Пользователь не найден' });

  const chatId = createDirectChat(req.user.id, peerId);
  emitChatUpdated(chatId);
  res.json({ chat: getChatSummaryForUser(chatId, req.user.id, getOnlineUserIds()) });
});

app.post('/api/chats/group', requireAuth, (req, res) => {
  const title = String(req.body?.title || '').trim().slice(0, 60);
  const description = String(req.body?.description || '').trim().slice(0, 200);
  const memberIds = Array.isArray(req.body?.memberIds) ? [...new Set(req.body.memberIds.map(String))] : [];
  if (!title) return res.status(400).json({ error: 'Введите название группы' });

  const now = Date.now();
  const chatId = uid('grp');
  db.prepare(
    `INSERT INTO chats (id, type, title, description, avatar_color, created_by, created_at, updated_at)
     VALUES (?, 'group', ?, ?, ?, ?, ?, ?)`
  ).run(chatId, title, description, pickColor(title + chatId), req.user.id, now, now);

  const insertMember = db.prepare(
    `INSERT OR IGNORE INTO chat_members (chat_id, user_id, role, last_read_at, joined_at) VALUES (?, ?, ?, ?, ?)`
  );
  insertMember.run(chatId, req.user.id, 'owner', now, now);
  for (const mId of memberIds) {
    if (mId === req.user.id) continue;
    if (db.prepare(`SELECT 1 FROM users WHERE id = ?`).get(mId)) {
      insertMember.run(chatId, mId, 'member', 0, now);
    }
  }

  const sysMsgId = uid('msg');
  db.prepare(
    `INSERT INTO messages (id, chat_id, sender_id, type, text, created_at, updated_at)
     VALUES (?, ?, ?, 'system', ?, ?, ?)`
  ).run(sysMsgId, chatId, req.user.id, `${req.user.name} создал(а) группу «${title}»`, now, now);

  emitChatUpdated(chatId);
  res.json({ chat: getChatSummaryForUser(chatId, req.user.id, getOnlineUserIds()) });
});

app.get('/api/chats/:chatId', requireAuth, (req, res) => {
  if (!isChatMember(req.params.chatId, req.user.id)) return res.status(403).json({ error: 'Нет доступа к чату' });
  const chat = getChatSummaryForUser(req.params.chatId, req.user.id, getOnlineUserIds());
  res.json({ chat });
});

app.patch('/api/chats/:chatId', requireAuth, (req, res) => {
  const { chatId } = req.params;
  if (!isChatMember(chatId, req.user.id)) return res.status(403).json({ error: 'Нет доступа' });

  if (req.body?.isPinned !== undefined) {
    db.prepare(`UPDATE chat_members SET is_pinned = ? WHERE chat_id = ? AND user_id = ?`).run(
      req.body.isPinned ? 1 : 0,
      chatId,
      req.user.id
    );
  }
  if (req.body?.isMuted !== undefined) {
    db.prepare(`UPDATE chat_members SET is_muted = ? WHERE chat_id = ? AND user_id = ?`).run(
      req.body.isMuted ? 1 : 0,
      chatId,
      req.user.id
    );
  }

  const chat = db.prepare(`SELECT * FROM chats WHERE id = ?`).get(chatId);
  if (chat?.type === 'group' && (req.body?.title !== undefined || req.body?.description !== undefined)) {
    const newTitle = req.body.title !== undefined ? String(req.body.title).trim().slice(0, 60) || chat.title : chat.title;
    const newDesc = req.body.description !== undefined ? String(req.body.description).trim().slice(0, 200) : chat.description;
    db.prepare(`UPDATE chats SET title = ?, description = ?, updated_at = ? WHERE id = ?`).run(
      newTitle,
      newDesc,
      Date.now(),
      chatId
    );
    emitChatUpdated(chatId);
  } else {
    emitChatUpdated(chatId, [req.user.id]);
  }

  res.json({ chat: getChatSummaryForUser(chatId, req.user.id, getOnlineUserIds()) });
});

app.post('/api/chats/:chatId/members', requireAuth, (req, res) => {
  const { chatId } = req.params;
  const userId = String(req.body?.userId || '');
  if (!isChatMember(chatId, req.user.id)) return res.status(403).json({ error: 'Нет доступа' });
  const chat = db.prepare(`SELECT * FROM chats WHERE id = ?`).get(chatId);
  if (!chat || chat.type !== 'group') return res.status(400).json({ error: 'Добавлять можно только в группы' });
  const target = db.prepare(`SELECT * FROM users WHERE id = ?`).get(userId);
  if (!target) return res.status(404).json({ error: 'Пользователь не найден' });

  const now = Date.now();
  db.prepare(`INSERT OR IGNORE INTO chat_members (chat_id, user_id, role, last_read_at, joined_at) VALUES (?, ?, 'member', 0, ?)`).run(
    chatId,
    userId,
    now
  );
  const msgId = uid('msg');
  db.prepare(
    `INSERT INTO messages (id, chat_id, sender_id, type, text, created_at, updated_at)
     VALUES (?, ?, ?, 'system', ?, ?, ?)`
  ).run(msgId, chatId, req.user.id, `${req.user.name} добавил(а) ${target.name}`, now, now);
  db.prepare(`UPDATE chats SET updated_at = ? WHERE id = ?`).run(now, chatId);

  const formatted = formatMessage(db.prepare(`SELECT * FROM messages WHERE id = ?`).get(msgId));
  emitToUsers(getChatMemberIds(chatId), 'message:new', formatted);
  emitChatUpdated(chatId);
  res.json({ chat: getChatSummaryForUser(chatId, req.user.id, getOnlineUserIds()) });
});

app.delete('/api/chats/:chatId/members/:memberId', requireAuth, (req, res) => {
  const { chatId, memberId } = req.params;
  if (!isChatMember(chatId, req.user.id)) return res.status(403).json({ error: 'Нет доступа' });
  const chat = db.prepare(`SELECT * FROM chats WHERE id = ?`).get(chatId);
  if (!chat || chat.type !== 'group') return res.status(400).json({ error: 'Нельзя удалить участника из этого чата' });

  const target = db.prepare(`SELECT name FROM users WHERE id = ?`).get(memberId);
  db.prepare(`DELETE FROM chat_members WHERE chat_id = ? AND user_id = ?`).run(chatId, memberId);
  io.to(`user:${memberId}`).emit('chat:removed', { chatId });

  const now = Date.now();
  const msgId = uid('msg');
  const txt =
    memberId === req.user.id
      ? `${req.user.name} покинул(а) группу`
      : `${req.user.name} удалил(а) ${target?.name || 'участника'}`;
  db.prepare(
    `INSERT INTO messages (id, chat_id, sender_id, type, text, created_at, updated_at)
     VALUES (?, ?, ?, 'system', ?, ?, ?)`
  ).run(msgId, chatId, req.user.id, txt, now, now);
  db.prepare(`UPDATE chats SET updated_at = ? WHERE id = ?`).run(now, chatId);

  const remaining = getChatMemberIds(chatId);
  emitToUsers(remaining, 'message:new', formatMessage(db.prepare(`SELECT * FROM messages WHERE id = ?`).get(msgId)));
  emitChatUpdated(chatId, remaining);
  res.json({ ok: true });
});

app.delete('/api/chats/:chatId', requireAuth, (req, res) => {
  const { chatId } = req.params;
  if (!isChatMember(chatId, req.user.id)) return res.status(403).json({ error: 'Нет доступа' });
  const chat = db.prepare(`SELECT * FROM chats WHERE id = ?`).get(chatId);
  if (!chat) return res.status(404).json({ error: 'Чат не найден' });
  if (chat.type === 'saved') return res.status(400).json({ error: 'Нельзя удалить «Избранное»' });

  const members = getChatMemberIds(chatId);
  if (chat.type === 'direct') {
    db.prepare(`DELETE FROM chats WHERE id = ?`).run(chatId);
    emitToUsers(members, 'chat:removed', { chatId });
  } else {
    db.prepare(`DELETE FROM chat_members WHERE chat_id = ? AND user_id = ?`).run(chatId, req.user.id);
    io.to(`user:${req.user.id}`).emit('chat:removed', { chatId });
    emitChatUpdated(chatId);
  }
  res.json({ ok: true });
});

app.post('/api/chats/:chatId/read', requireAuth, (req, res) => {
  const { chatId } = req.params;
  if (!isChatMember(chatId, req.user.id)) return res.status(403).json({ error: 'Нет доступа' });
  const readAt = Number(req.body?.readAt || Date.now());
  db.prepare(`UPDATE chat_members SET last_read_at = MAX(last_read_at, ?) WHERE chat_id = ? AND user_id = ?`).run(
    readAt,
    chatId,
    req.user.id
  );
  const memberIds = getChatMemberIds(chatId);
  emitToUsers(memberIds, 'chat:read', { chatId, userId: req.user.id, readAt });
  emitChatUpdated(chatId, [req.user.id]);
  res.json({ ok: true, readAt });
});

app.post('/api/chats/:chatId/pin', requireAuth, (req, res) => {
  const { chatId } = req.params;
  if (!isChatMember(chatId, req.user.id)) return res.status(403).json({ error: 'Нет доступа' });
  const messageId = req.body?.messageId ? String(req.body.messageId) : null;
  if (messageId) {
    const msg = db.prepare(`SELECT id FROM messages WHERE id = ? AND chat_id = ? AND deleted_for_all = 0`).get(messageId, chatId);
    if (!msg) return res.status(404).json({ error: 'Сообщение не найдено' });
  }
  db.prepare(`UPDATE chats SET pinned_message_id = ? WHERE id = ?`).run(messageId, chatId);
  emitChatUpdated(chatId);
  res.json({ ok: true, pinnedMessageId: messageId });
});

// ----------------- MESSAGE ROUTES -----------------
app.get('/api/chats/:chatId/messages', requireAuth, (req, res) => {
  const { chatId } = req.params;
  if (!isChatMember(chatId, req.user.id)) return res.status(403).json({ error: 'Нет доступа' });
  const q = String(req.query.q || '').trim().toLowerCase();
  const limit = Math.min(Number(req.query.limit || 200), 500);

  const rows = q
    ? db
        .prepare(
          `SELECT msg.* FROM messages msg
           LEFT JOIN message_hidden mh ON mh.message_id = msg.id AND mh.user_id = ?
           WHERE msg.chat_id = ? AND mh.user_id IS NULL AND msg.deleted_for_all = 0
             AND (LOWER(msg.text) LIKE ? OR LOWER(COALESCE(msg.attachment_name, '')) LIKE ?)
           ORDER BY msg.created_at ASC
           LIMIT ?`
        )
        .all(req.user.id, chatId, `%${q}%`, `%${q}%`, limit)
    : db
        .prepare(
          `SELECT msg.* FROM messages msg
           LEFT JOIN message_hidden mh ON mh.message_id = msg.id AND mh.user_id = ?
           WHERE msg.chat_id = ? AND mh.user_id IS NULL
           ORDER BY msg.created_at ASC
           LIMIT ?`
        )
        .all(req.user.id, chatId, limit);

  res.json({ messages: rows.map(formatMessage) });
});

app.post('/api/chats/:chatId/messages', requireAuth, (req, res) => {
  const { chatId } = req.params;
  if (!isChatMember(chatId, req.user.id)) return res.status(403).json({ error: 'Нет доступа' });

  const type = ['text', 'image', 'file', 'voice'].includes(req.body?.type) ? req.body.type : 'text';
  const text = String(req.body?.text || '').trim().slice(0, 4000);
  const attachmentUrl = req.body?.attachmentUrl ? String(req.body.attachmentUrl) : null;
  const attachmentName = req.body?.attachmentName ? String(req.body.attachmentName).slice(0, 200) : null;
  const attachmentSize = req.body?.attachmentSize ? Number(req.body.attachmentSize) : null;
  const attachmentMime = req.body?.attachmentMime ? String(req.body.attachmentMime).slice(0, 120) : null;
  const durationSec = req.body?.durationSec !== undefined && req.body?.durationSec !== null ? Number(req.body.durationSec) : null;
  const replyToId = req.body?.replyToId ? String(req.body.replyToId) : null;

  if (type === 'text' && !text) return res.status(400).json({ error: 'Пустое сообщение' });
  if (type !== 'text' && !attachmentUrl) return res.status(400).json({ error: 'Отсутствует вложение' });

  const now = Date.now();
  const id = uid('msg');
  db.prepare(
    `INSERT INTO messages (
       id, chat_id, sender_id, type, text, attachment_url, attachment_name, attachment_size, attachment_mime,
       duration_sec, reply_to_id, created_at, updated_at
     ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
  ).run(id, chatId, req.user.id, type, text, attachmentUrl, attachmentName, attachmentSize, attachmentMime, durationSec, replyToId, now, now);

  db.prepare(`UPDATE chats SET updated_at = ? WHERE id = ?`).run(now, chatId);
  db.prepare(`UPDATE chat_members SET last_read_at = MAX(last_read_at, ?) WHERE chat_id = ? AND user_id = ?`).run(
    now,
    chatId,
    req.user.id
  );

  const formatted = formatMessage(db.prepare(`SELECT * FROM messages WHERE id = ?`).get(id));
  const memberIds = getChatMemberIds(chatId);
  emitToUsers(memberIds, 'message:new', formatted);
  emitChatUpdated(chatId, memberIds);

  res.json({ message: formatted });
});

app.post('/api/messages/forward', requireAuth, (req, res) => {
  const messageId = String(req.body?.messageId || '');
  const targetChatIds = Array.isArray(req.body?.targetChatIds) ? [...new Set(req.body.targetChatIds.map(String))] : [];
  if (!messageId || targetChatIds.length === 0) {
    return res.status(400).json({ error: 'Выберите сообщение и чат для пересылки' });
  }

  const orig = db.prepare(`SELECT * FROM messages WHERE id = ? AND deleted_for_all = 0`).get(messageId);
  if (!orig || !isChatMember(orig.chat_id, req.user.id)) {
    return res.status(404).json({ error: 'Сообщение не найдено' });
  }
  const origSender = db.prepare(`SELECT name FROM users WHERE id = ?`).get(orig.sender_id);
  const forwardedFrom = orig.forwarded_from_name || origSender?.name || 'Пользователь';
  const now = Date.now();
  const created = [];

  for (const targetChatId of targetChatIds) {
    if (!isChatMember(targetChatId, req.user.id)) continue;
    const id = uid('msg');
    db.prepare(
      `INSERT INTO messages (
         id, chat_id, sender_id, type, text, attachment_url, attachment_name, attachment_size, attachment_mime,
         duration_sec, forwarded_from_name, created_at, updated_at
       ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      id,
      targetChatId,
      req.user.id,
      orig.type,
      orig.text,
      orig.attachment_url,
      orig.attachment_name,
      orig.attachment_size,
      orig.attachment_mime,
      orig.duration_sec,
      forwardedFrom,
      now,
      now
    );
    db.prepare(`UPDATE chats SET updated_at = ? WHERE id = ?`).run(now, targetChatId);
    db.prepare(`UPDATE chat_members SET last_read_at = MAX(last_read_at, ?) WHERE chat_id = ? AND user_id = ?`).run(
      now,
      targetChatId,
      req.user.id
    );
    const formatted = formatMessage(db.prepare(`SELECT * FROM messages WHERE id = ?`).get(id));
    created.push(formatted);
    const memberIds = getChatMemberIds(targetChatId);
    emitToUsers(memberIds, 'message:new', formatted);
    emitChatUpdated(targetChatId, memberIds);
  }

  res.json({ messages: created });
});

app.patch('/api/messages/:messageId', requireAuth, (req, res) => {
  const msg = db.prepare(`SELECT * FROM messages WHERE id = ?`).get(req.params.messageId);
  if (!msg || !isChatMember(msg.chat_id, req.user.id)) return res.status(404).json({ error: 'Сообщение не найдено' });
  if (msg.sender_id !== req.user.id) return res.status(403).json({ error: 'Можно редактировать только свои сообщения' });
  if (msg.deleted_for_all) return res.status(400).json({ error: 'Сообщение удалено' });

  const text = String(req.body?.text || '').trim().slice(0, 4000);
  if (msg.type === 'text' && !text) return res.status(400).json({ error: 'Текст не может быть пустым' });

  db.prepare(`UPDATE messages SET text = ?, is_edited = 1, updated_at = ? WHERE id = ?`).run(text, Date.now(), msg.id);
  const formatted = formatMessage(db.prepare(`SELECT * FROM messages WHERE id = ?`).get(msg.id));
  const memberIds = getChatMemberIds(msg.chat_id);
  emitToUsers(memberIds, 'message:updated', formatted);
  emitChatUpdated(msg.chat_id, memberIds);
  res.json({ message: formatted });
});

app.delete('/api/messages/:messageId', requireAuth, (req, res) => {
  const msg = db.prepare(`SELECT * FROM messages WHERE id = ?`).get(req.params.messageId);
  if (!msg || !isChatMember(msg.chat_id, req.user.id)) return res.status(404).json({ error: 'Сообщение не найдено' });

  const scope = req.query.scope === 'me' ? 'me' : 'all';
  if (scope === 'me') {
    db.prepare(`INSERT OR IGNORE INTO message_hidden (message_id, user_id) VALUES (?, ?)`).run(msg.id, req.user.id);
    io.to(`user:${req.user.id}`).emit('message:deleted', { chatId: msg.chat_id, messageId: msg.id, scope: 'me' });
    emitChatUpdated(msg.chat_id, [req.user.id]);
    return res.json({ ok: true });
  }

  const member = db.prepare(`SELECT role FROM chat_members WHERE chat_id = ? AND user_id = ?`).get(msg.chat_id, req.user.id);
  if (msg.sender_id !== req.user.id && member?.role !== 'owner' && member?.role !== 'admin') {
    return res.status(403).json({ error: 'Недостаточно прав для удаления у всех' });
  }

  db.prepare(`UPDATE messages SET deleted_for_all = 1, text = '', updated_at = ? WHERE id = ?`).run(Date.now(), msg.id);
  db.prepare(`DELETE FROM reactions WHERE message_id = ?`).run(msg.id);
  db.prepare(`UPDATE chats SET pinned_message_id = NULL WHERE id = ? AND pinned_message_id = ?`).run(msg.chat_id, msg.id);

  const memberIds = getChatMemberIds(msg.chat_id);
  emitToUsers(memberIds, 'message:deleted', { chatId: msg.chat_id, messageId: msg.id, scope: 'all' });
  emitChatUpdated(msg.chat_id, memberIds);
  res.json({ ok: true });
});

app.post('/api/messages/:messageId/reactions', requireAuth, (req, res) => {
  const emoji = String(req.body?.emoji || '').trim().slice(0, 12);
  if (!emoji) return res.status(400).json({ error: 'Не указана реакция' });
  const msg = db.prepare(`SELECT * FROM messages WHERE id = ?`).get(req.params.messageId);
  if (!msg || !isChatMember(msg.chat_id, req.user.id) || msg.deleted_for_all) {
    return res.status(404).json({ error: 'Сообщение не найдено' });
  }

  const existing = db
    .prepare(`SELECT 1 FROM reactions WHERE message_id = ? AND user_id = ? AND emoji = ?`)
    .get(msg.id, req.user.id, emoji);
  if (existing) {
    db.prepare(`DELETE FROM reactions WHERE message_id = ? AND user_id = ? AND emoji = ?`).run(msg.id, req.user.id, emoji);
  } else {
    db.prepare(`INSERT INTO reactions (message_id, user_id, emoji, created_at) VALUES (?, ?, ?, ?)`).run(
      msg.id,
      req.user.id,
      emoji,
      Date.now()
    );
  }

  const formatted = formatMessage(db.prepare(`SELECT * FROM messages WHERE id = ?`).get(msg.id));
  emitToUsers(getChatMemberIds(msg.chat_id), 'message:updated', formatted);
  res.json({ message: formatted });
});

// ----------------- SOCKET.IO -----------------
io.use((socket, next) => {
  const cookies = parseCookieHeader(socket.handshake.headers.cookie || '');
  const userId = verifySessionToken(cookies[SESSION_COOKIE]);
  if (!userId) return next(new Error('Unauthorized'));
  const user = db.prepare(`SELECT id, name FROM users WHERE id = ?`).get(userId);
  if (!user) return next(new Error('Unauthorized'));
  socket.userId = user.id;
  socket.userName = user.name;
  next();
});

io.on('connection', (socket) => {
  const { userId, userName } = socket;
  socket.join(`user:${userId}`);

  if (!userSockets.has(userId)) {
    userSockets.set(userId, new Set());
  }
  const wasOffline = userSockets.get(userId).size === 0;
  userSockets.get(userId).add(socket.id);

  if (wasOffline) {
    db.prepare(`UPDATE users SET last_seen = ? WHERE id = ?`).run(Date.now(), userId);
    io.emit('presence:update', { userId, isOnline: true, lastSeen: Date.now() });
  }

  socket.on('typing:start', ({ chatId, mode = 'text' } = {}) => {
    if (!chatId || !isChatMember(chatId, userId)) return;
    const members = getChatMemberIds(chatId).filter((id) => id !== userId);
    emitToUsers(members, 'typing:update', { chatId, userId, userName, mode, isTyping: true });
  });

  socket.on('typing:stop', ({ chatId } = {}) => {
    if (!chatId || !isChatMember(chatId, userId)) return;
    const members = getChatMemberIds(chatId).filter((id) => id !== userId);
    emitToUsers(members, 'typing:update', { chatId, userId, userName, isTyping: false });
  });

  socket.on('disconnect', () => {
    const set = userSockets.get(userId);
    if (set) {
      set.delete(socket.id);
      if (set.size === 0) {
        userSockets.delete(userId);
        const now = Date.now();
        db.prepare(`UPDATE users SET last_seen = ? WHERE id = ?`).run(now, userId);
        io.emit('presence:update', { userId, isOnline: false, lastSeen: now });
      }
    }
  });
});

// ----------------- STATIC SPA -----------------
if (fs.existsSync(PUBLIC_DIR)) {
  app.use(express.static(PUBLIC_DIR));
  app.get('*', (req, res, next) => {
    if (req.path.startsWith('/api') || req.path.startsWith('/uploads') || req.path.startsWith('/socket.io')) {
      return next();
    }
    res.sendFile(path.join(PUBLIC_DIR, 'index.html'));
  });
} else {
  app.get('/', (_req, res) => {
    res.send('TelePulse API работает. Выполните `npm run build` чтобы собрать веб-клиент.');
  });
}

// Error handler
app.use((err, _req, res, _next) => {
  if (err?.code === 'LIMIT_FILE_SIZE') {
    return res.status(413).json({ error: 'Файл слишком большой (максимум 25 МБ)' });
  }
  console.error('[Server Error]', err);
  res.status(500).json({ error: err?.message || 'Внутренняя ошибка сервера' });
});

server.listen(PORT, () => {
  console.log(`\n🚀 TelePulse запущен: ${APP_URL}`);
  console.log(`🔐 Google OAuth: ${GOOGLE_OAUTH_ENABLED ? 'ВКЛЮЧЁН' : 'не настроен (работает демо-вход; добавьте ключи в .env)'}`);
  console.log(`💾 SQLite база: ${path.join('data', 'telepulse.sqlite')}\n`);
});
