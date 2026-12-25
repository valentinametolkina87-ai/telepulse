import React, { useEffect, useState } from 'react';
import { Check, FolderPlus, Plus, Trash2, UserPlus, Users, X } from 'lucide-react';
import Avatar from './Avatar.jsx';
import { api } from '../api.js';
import { formatLastSeen, pluralize } from '../utils.js';

function ModalFrame({ title, onClose, children, footer }) {
  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  return (
    <div className="modal-backdrop" onMouseDown={onClose}>
      <div className="modal" onMouseDown={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <h3>{title}</h3>
          <button type="button" className="icon-btn" onClick={onClose}>
            <X size={20} />
          </button>
        </div>
        <div className="modal-body">{children}</div>
        {footer && <div className="modal-footer">{footer}</div>}
      </div>
    </div>
  );
}

export function NewChatModal({ onClose, onSelectUser, onOpenGroup }) {
  const [q, setQ] = useState('');
  const [users, setUsers] = useState([]);

  useEffect(() => {
    let active = true;
    api.listUsers(q).then((d) => {
      if (active) setUsers(d.users || []);
    }).catch(() => {});
    return () => { active = false; };
  }, [q]);

  return (
    <ModalFrame title="Новый чат" onClose={onClose}>
      <button type="button" className="user-pick-item" onClick={onOpenGroup}>
        <div
          style={{
            width: 40,
            height: 40,
            borderRadius: '50%',
            background: 'var(--accent-soft)',
            color: 'var(--accent)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Users size={20} />
        </div>
        <div className="user-pick-meta">
          <div className="user-pick-name" style={{ color: 'var(--accent)' }}>Создать группу</div>
          <div className="user-pick-sub">Общайтесь сразу с несколькими участниками</div>
        </div>
      </button>

      <input
        className="input"
        placeholder="Поиск по имени, @username или email…"
        value={q}
        onChange={(e) => setQ(e.target.value)}
      />

      <div className="user-pick-list">
        {users.length === 0 && (
          <div style={{ textAlign: 'center', padding: 16, color: 'var(--text-secondary)', fontSize: 13.5 }}>
            Пользователи не найдены
          </div>
        )}
        {users.map((u) => (
          <button key={u.id} type="button" className="user-pick-item" onClick={() => onSelectUser(u.id)}>
            <Avatar name={u.name} src={u.avatarUrl} color={u.avatarColor} size={40} isOnline={u.isOnline} />
            <div className="user-pick-meta">
              <div className="user-pick-name">{u.name}</div>
              <div className="user-pick-sub">{u.username ? `@${u.username}` : u.email}</div>
            </div>
          </button>
        ))}
      </div>
    </ModalFrame>
  );
}

export function NewGroupModal({ onClose, onCreate }) {
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [users, setUsers] = useState([]);
  const [selected, setSelected] = useState([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    api.listUsers('').then((d) => setUsers(d.users || [])).catch(() => {});
  }, []);

  const toggle = (id) => {
    setSelected((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const submit = async () => {
    if (!title.trim()) return;
    setLoading(true);
    try {
      await onCreate({ title: title.trim(), description: description.trim(), memberIds: selected });
      onClose();
    } finally {
      setLoading(false);
    }
  };

  return (
    <ModalFrame
      title="Новая группа"
      onClose={onClose}
      footer={
        <>
          <button type="button" className="btn btn-ghost" onClick={onClose}>Отмена</button>
          <button type="button" className="btn btn-primary" disabled={!title.trim() || loading} onClick={submit}>
            Создать
          </button>
        </>
      }
    >
      <div className="field">
        <label>Название группы</label>
        <input className="input" placeholder="Например, Друзья" value={title} onChange={(e) => setTitle(e.target.value)} autoFocus />
      </div>
      <div className="field">
        <label>Описание (необязательно)</label>
        <input className="input" placeholder="О чём эта группа?" value={description} onChange={(e) => setDescription(e.target.value)} />
      </div>
      <div className="field">
        <label>Участники ({selected.length})</label>
        <div className="user-pick-list">
          {users.map((u) => {
            const active = selected.includes(u.id);
            return (
              <button
                key={u.id}
                type="button"
                className={`user-pick-item ${active ? 'selected' : ''}`}
                onClick={() => toggle(u.id)}
              >
                <Avatar name={u.name} src={u.avatarUrl} color={u.avatarColor} size={38} />
                <div className="user-pick-meta">
                  <div className="user-pick-name">{u.name}</div>
                  <div className="user-pick-sub">{u.username ? `@${u.username}` : u.email}</div>
                </div>
                {active && <Check size={18} color="var(--accent)" />}
              </button>
            );
          })}
        </div>
      </div>
    </ModalFrame>
  );
}

export function ForwardModal({ chats, onClose, onForward }) {
  const [selected, setSelected] = useState([]);
  const [q, setQ] = useState('');

  const filtered = chats.filter((c) => c.title.toLowerCase().includes(q.toLowerCase()));
  const toggle = (id) => {
    setSelected((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  return (
    <ModalFrame
      title="Переслать сообщение"
      onClose={onClose}
      footer={
        <>
          <button type="button" className="btn btn-ghost" onClick={onClose}>Отмена</button>
          <button
            type="button"
            className="btn btn-primary"
            disabled={selected.length === 0}
            onClick={() => {
              onForward(selected);
              onClose();
            }}
          >
            Переслать ({selected.length})
          </button>
        </>
      }
    >
      <input className="input" placeholder="Найти чат…" value={q} onChange={(e) => setQ(e.target.value)} />
      <div className="user-pick-list">
        {filtered.map((c) => {
          const active = selected.includes(c.id);
          return (
            <button key={c.id} type="button" className={`user-pick-item ${active ? 'selected' : ''}`} onClick={() => toggle(c.id)}>
              <Avatar name={c.title} src={c.avatarUrl} color={c.avatarColor} size={38} type={c.type} />
              <div className="user-pick-meta">
                <div className="user-pick-name">{c.title}</div>
                <div className="user-pick-sub">{c.type === 'group' ? 'Группа' : c.type === 'saved' ? 'Заметки' : 'Личный чат'}</div>
              </div>
              {active && <Check size={18} color="var(--accent)" />}
            </button>
          );
        })}
      </div>
    </ModalFrame>
  );
}

export function ProfileModal({ user, onClose, onSaved, onError }) {
  const [name, setName] = useState(user.name || '');
  const [username, setUsername] = useState(user.username || '');
  const [bio, setBio] = useState(user.bio || '');
  const [avatarUrl, setAvatarUrl] = useState(user.avatarUrl || '');
  const [saving, setSaving] = useState(false);

  const handleAvatarUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const uploaded = await api.uploadFile(file, 'image');
      setAvatarUrl(uploaded.url);
    } catch (err) {
      onError?.(err.message);
    }
  };

  const save = async () => {
    setSaving(true);
    try {
      const { user: updated } = await api.updateMe({
        name: name.trim(),
        username: username.trim(),
        bio: bio.trim(),
        avatarUrl: avatarUrl || null,
      });
      onSaved(updated);
      onClose();
    } catch (err) {
      onError?.(err.message);
    } finally {
      setSaving(false);
    }
  };

  return (
    <ModalFrame
      title="Профиль"
      onClose={onClose}
      footer={
        <>
          <button type="button" className="btn btn-ghost" onClick={onClose}>Закрыть</button>
          <button type="button" className="btn btn-primary" disabled={saving || !name.trim()} onClick={save}>
            Сохранить
          </button>
        </>
      }
    >
      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 10 }}>
        <Avatar name={name || user.name} src={avatarUrl} color={user.avatarColor} size={82} />
        <label className="chip-btn" style={{ cursor: 'pointer' }}>
          Сменить фото
          <input type="file" accept="image/*" hidden onChange={handleAvatarUpload} />
        </label>
        <div style={{ fontSize: 12.5, color: 'var(--text-secondary)' }}>{user.email}</div>
      </div>

      <div className="field">
        <label>Имя</label>
        <input className="input" value={name} onChange={(e) => setName(e.target.value)} />
      </div>
      <div className="field">
        <label>Имя пользователя (@username)</label>
        <input className="input" placeholder="username" value={username} onChange={(e) => setUsername(e.target.value)} />
      </div>
      <div className="field">
        <label>О себе</label>
        <input className="input" placeholder="Пара слов о себе…" value={bio} onChange={(e) => setBio(e.target.value)} />
      </div>
    </ModalFrame>
  );
}

export function ChatInfoModal({ chat, currentUser, onClose, onChatUpdated, onDeleteChat }) {
  const [adding, setAdding] = useState(false);
  const [allUsers, setAllUsers] = useState([]);

  useEffect(() => {
    if (!adding) return;
    api.listUsers('').then((d) => setAllUsers(d.users || [])).catch(() => {});
  }, [adding]);

  const nonMembers = allUsers.filter((u) => !chat.members?.some((m) => m.id === u.id));

  const addMember = async (userId) => {
    const { chat: updated } = await api.addGroupMember(chat.id, userId);
    onChatUpdated(updated);
  };

  const removeMember = async (memberId) => {
    await api.removeGroupMember(chat.id, memberId);
    if (memberId === currentUser.id) {
      onClose();
    } else {
      const { chat: updated } = await api.getChat(chat.id);
      onChatUpdated(updated);
    }
  };

  return (
    <ModalFrame
      title={chat.type === 'group' ? 'О группе' : chat.type === 'saved' ? 'Избранное' : 'Информация'}
      onClose={onClose}
      footer={
        chat.type !== 'saved' ? (
          <button type="button" className="btn btn-danger" onClick={() => { onDeleteChat(chat); onClose(); }}>
            {chat.type === 'group' ? 'Покинуть группу' : 'Удалить чат'}
          </button>
        ) : null
      }
    >
      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 8, textAlign: 'center' }}>
        <Avatar
          name={chat.title}
          src={chat.avatarUrl}
          color={chat.avatarColor}
          size={76}
          type={chat.type}
          isOnline={chat.type === 'direct' && chat.peer?.isOnline}
        />
        <div style={{ fontSize: 19, fontWeight: 700 }}>{chat.title}</div>
        <div style={{ fontSize: 13, color: 'var(--text-secondary)' }}>
          {chat.type === 'group'
            ? pluralize(chat.memberCount, 'участник', 'участника', 'участников')
            : chat.type === 'saved'
              ? 'Сохраняйте заметки и файлы для себя'
              : formatLastSeen(chat.peer?.lastSeen, chat.peer?.isOnline)}
        </div>
        {chat.description && <div style={{ fontSize: 13.5, color: 'var(--text-primary)', marginTop: 4 }}>{chat.description}</div>}
        {chat.type === 'direct' && chat.peer?.username && (
          <div style={{ fontSize: 13, color: 'var(--accent)' }}>@{chat.peer.username}</div>
        )}
      </div>

      {chat.type === 'group' && (
        <div className="field">
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <label>Участники</label>
            <button type="button" className="chip-btn" onClick={() => setAdding((v) => !v)}>
              <UserPlus size={13} style={{ marginRight: 5, verticalAlign: 'middle' }} />
              {adding ? 'Готово' : 'Добавить'}
            </button>
          </div>

          {adding && (
            <div className="user-pick-list" style={{ marginBottom: 8, borderBottom: '1px solid var(--border-subtle)', paddingBottom: 8 }}>
              {nonMembers.length === 0 ? (
                <div style={{ fontSize: 12.5, color: 'var(--text-secondary)', padding: 6 }}>Все пользователи уже в группе</div>
              ) : (
                nonMembers.map((u) => (
                  <button key={u.id} type="button" className="user-pick-item" onClick={() => addMember(u.id)}>
                    <Avatar name={u.name} src={u.avatarUrl} color={u.avatarColor} size={34} />
                    <div className="user-pick-meta">
                      <div className="user-pick-name">{u.name}</div>
                    </div>
                    <Plus size={17} color="var(--accent)" />
                  </button>
                ))
              )}
            </div>
          )}

          <div className="user-pick-list">
            {(chat.members || []).map((m) => (
              <div key={m.id} className="user-pick-item">
                <Avatar name={m.name} src={m.avatarUrl} color={m.avatarColor} size={36} isOnline={m.isOnline} />
                <div className="user-pick-meta">
                  <div className="user-pick-name">
                    {m.name} {m.id === currentUser.id && <span style={{ color: 'var(--text-secondary)', fontWeight: 400 }}>(вы)</span>}
                  </div>
                  <div className="user-pick-sub">
                    {m.role === 'owner' ? 'владелец' : m.role === 'admin' ? 'админ' : formatLastSeen(m.lastSeen, m.isOnline)}
                  </div>
                </div>
                {chat.role === 'owner' && m.id !== currentUser.id && (
                  <button type="button" className="icon-btn danger" onClick={() => removeMember(m.id)} title="Удалить">
                    <Trash2 size={16} />
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
      )}
    </ModalFrame>
  );
}

export function FoldersModal({ folders, chats, onClose, onFoldersChanged }) {
  const [name, setName] = useState('');
  const [selectedChats, setSelectedChats] = useState([]);

  const toggleChat = (id) => {
    setSelectedChats((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const create = async () => {
    if (!name.trim()) return;
    await api.createFolder({ name: name.trim(), chatIds: selectedChats });
    setName('');
    setSelectedChats([]);
    await onFoldersChanged();
  };

  const remove = async (id) => {
    await api.deleteFolder(id);
    await onFoldersChanged();
  };

  return (
    <ModalFrame title="Папки чатов" onClose={onClose}>
      {folders.length > 0 && (
        <div className="field">
          <label>Ваши папки</label>
          {folders.map((f) => (
            <div key={f.id} className="toggle-row" style={{ background: 'var(--bg-input)', borderRadius: 10, padding: '8px 12px' }}>
              <div>
                <div style={{ fontWeight: 600 }}>{f.name}</div>
                <div style={{ fontSize: 12, color: 'var(--text-secondary)' }}>{f.chatIds.length} чат(ов)</div>
              </div>
              <button type="button" className="icon-btn danger" onClick={() => remove(f.id)}>
                <Trash2 size={16} />
              </button>
            </div>
          ))}
        </div>
      )}

      <div className="field">
        <label>Создать новую папку</label>
        <input className="input" placeholder="Например, Работа" value={name} onChange={(e) => setName(e.target.value)} />
      </div>

      <div className="field">
        <label>Выберите чаты для папки ({selectedChats.length})</label>
        <div className="user-pick-list">
          {chats.map((c) => {
            const active = selectedChats.includes(c.id);
            return (
              <button key={c.id} type="button" className={`user-pick-item ${active ? 'selected' : ''}`} onClick={() => toggleChat(c.id)}>
                <Avatar name={c.title} src={c.avatarUrl} color={c.avatarColor} size={34} type={c.type} />
                <div className="user-pick-meta">
                  <div className="user-pick-name">{c.title}</div>
                </div>
                {active && <Check size={17} color="var(--accent)" />}
              </button>
            );
          })}
        </div>
      </div>

      <button type="button" className="btn btn-primary" disabled={!name.trim()} onClick={create}>
        <FolderPlus size={17} />
        <span>Добавить папку</span>
      </button>
    </ModalFrame>
  );
}
