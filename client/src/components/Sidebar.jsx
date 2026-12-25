import React, { useEffect, useRef, useState } from 'react';
import {
  BellOff,
  Bookmark,
  Check,
  CheckCheck,
  Edit3,
  FolderPlus,
  LogOut,
  Menu,
  Moon,
  Pin,
  Search,
  Settings,
  Sun,
  Users,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import Avatar from './Avatar.jsx';
import { formatChatListTime, getMessagePreview } from '../utils.js';

export default function Sidebar({
  user,
  chats,
  folders,
  activeChatId,
  activeFolder,
  onSelectFolder,
  onSelectChat,
  onOpenUserChat,
  searchQuery,
  onSearchChange,
  searchUsers,
  typingByChat,
  theme,
  onToggleTheme,
  soundEnabled,
  onToggleSound,
  onOpenModal,
  onLogout,
  onChatContextMenu,
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  const menuRef = useRef(null);

  useEffect(() => {
    if (!menuOpen) return;
    const onDocClick = (e) => {
      if (menuRef.current && !menuRef.current.contains(e.target)) setMenuOpen(false);
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, [menuOpen]);

  const builtinTabs = [
    { id: 'all', name: 'Все', unread: chats.filter((c) => c.unreadCount > 0 && !c.isMuted).length },
    {
      id: 'direct',
      name: 'Личные',
      unread: chats.filter((c) => c.type === 'direct' && c.unreadCount > 0 && !c.isMuted).length,
    },
    {
      id: 'group',
      name: 'Группы',
      unread: chats.filter((c) => c.type === 'group' && c.unreadCount > 0 && !c.isMuted).length,
    },
  ];

  const customTabs = folders.map((f) => ({
    id: `folder:${f.id}`,
    name: f.name,
    unread: chats.filter((c) => f.chatIds.includes(c.id) && c.unreadCount > 0 && !c.isMuted).length,
  }));

  const q = searchQuery.trim().toLowerCase();

  const filteredChats = chats.filter((chat) => {
    if (q) {
      const hay = `${chat.title} ${chat.peer?.username || ''} ${chat.peer?.email || ''} ${chat.lastMessage?.text || ''}`.toLowerCase();
      return hay.includes(q);
    }
    if (activeFolder === 'direct') return chat.type === 'direct';
    if (activeFolder === 'group') return chat.type === 'group';
    if (activeFolder.startsWith('folder:')) {
      const fid = activeFolder.replace('folder:', '');
      const fld = folders.find((f) => f.id === fid);
      return fld ? fld.chatIds.includes(chat.id) : true;
    }
    return true;
  });

  return (
    <aside className="sidebar">
      <div className="sidebar-top" ref={menuRef}>
        <button
          type="button"
          className="icon-btn"
          onClick={() => setMenuOpen((v) => !v)}
          aria-label="Меню"
        >
          <Menu size={21} />
        </button>

        <div className="search-box">
          <Search size={16} className="search-icon" />
          <input
            placeholder="Поиск"
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
          />
          {searchQuery && (
            <button
              type="button"
              className="search-clear"
              onClick={() => onSearchChange('')}
              aria-label="Очистить"
            >
              <X size={15} />
            </button>
          )}
        </div>

        {menuOpen && (
          <div className="menu-dropdown">
            <div className="menu-user-card">
              <Avatar name={user.name} src={user.avatarUrl} color={user.avatarColor} size={40} isOnline />
              <div className="info">
                <div className="name">{user.name}</div>
                <div className="sub">{user.username ? `@${user.username}` : user.email}</div>
              </div>
            </div>

            <button
              type="button"
              className="menu-item"
              onClick={() => {
                setMenuOpen(false);
                const saved = chats.find((c) => c.type === 'saved');
                if (saved) onSelectChat(saved.id);
              }}
            >
              <Bookmark size={18} color="var(--accent)" />
              <span>Избранное</span>
            </button>

            <button
              type="button"
              className="menu-item"
              onClick={() => {
                setMenuOpen(false);
                onOpenModal('new-group');
              }}
            >
              <Users size={18} />
              <span>Создать группу</span>
            </button>

            <button
              type="button"
              className="menu-item"
              onClick={() => {
                setMenuOpen(false);
                onOpenModal('folders');
              }}
            >
              <FolderPlus size={18} />
              <span>Папки чатов</span>
            </button>

            <button
              type="button"
              className="menu-item"
              onClick={() => {
                setMenuOpen(false);
                onOpenModal('profile');
              }}
            >
              <Settings size={18} />
              <span>Профиль и настройки</span>
            </button>

            <div className="menu-sep" />

            <button type="button" className="menu-item" onClick={onToggleTheme}>
              {theme === 'dark' ? <Sun size={18} /> : <Moon size={18} />}
              <span>{theme === 'dark' ? 'Светлая тема' : 'Тёмная тема'}</span>
            </button>

            <button type="button" className="menu-item" onClick={onToggleSound}>
              {soundEnabled ? <Volume2 size={18} /> : <VolumeX size={18} />}
              <span>Звук уведомлений: {soundEnabled ? 'вкл' : 'выкл'}</span>
            </button>

            <div className="menu-sep" />

            <button
              type="button"
              className="menu-item danger"
              onClick={() => {
                setMenuOpen(false);
                onLogout();
              }}
            >
              <LogOut size={18} />
              <span>Выйти</span>
            </button>
          </div>
        )}
      </div>

      {!q && (
        <div className="folder-tabs">
          {[...builtinTabs, ...customTabs].map((tab) => (
            <button
              key={tab.id}
              type="button"
              className={`folder-tab ${activeFolder === tab.id ? 'active' : ''}`}
              onClick={() => onSelectFolder(tab.id)}
            >
              <span>{tab.name}</span>
              {tab.unread > 0 && <span className="folder-badge">{tab.unread}</span>}
            </button>
          ))}
        </div>
      )}

      <div className="chat-list">
        {filteredChats.length === 0 && !q && (
          <div style={{ padding: 28, textAlign: 'center', color: 'var(--text-secondary)', fontSize: 13.5 }}>
            В этой папке пока нет чатов
          </div>
        )}

        {filteredChats.map((chat) => {
          const isActive = chat.id === activeChatId;
          const typingUsers = Object.values(typingByChat[chat.id] || {});
          const lastMsg = chat.lastMessage;
          const isOwnLast = lastMsg && lastMsg.senderId === user.id && lastMsg.type !== 'system';
          const isRead = isOwnLast && chat.peerLastReadAt >= lastMsg.createdAt;

          let previewText = getMessagePreview(lastMsg);
          if (chat.type === 'group' && lastMsg && lastMsg.type !== 'system' && !lastMsg.deletedForAll) {
            const prefix = lastMsg.senderId === user.id ? 'Вы' : lastMsg.sender?.name?.split(' ')[0] || '';
            if (prefix) previewText = `${prefix}: ${previewText}`;
          }

          return (
            <button
              key={chat.id}
              type="button"
              className={`chat-item ${isActive ? 'active' : ''}`}
              onClick={() => onSelectChat(chat.id)}
              onContextMenu={(e) => {
                e.preventDefault();
                onChatContextMenu(e, chat);
              }}
            >
              <Avatar
                name={chat.title}
                src={chat.avatarUrl}
                color={chat.avatarColor}
                size={48}
                type={chat.type}
                isOnline={chat.type === 'direct' && chat.peer?.isOnline}
              />

              <div className="chat-item-body">
                <div className="chat-item-row">
                  <div className="chat-item-title">
                    <span>{chat.title}</span>
                    {chat.isMuted && <BellOff size={13} className="chat-item-meta-icon" />}
                  </div>
                  <div className="chat-item-time">
                    {isOwnLast &&
                      (isRead ? (
                        <CheckCheck size={14} className="tick-read" />
                      ) : (
                        <Check size={14} />
                      ))}
                    <span>{formatChatListTime(lastMsg?.createdAt || chat.updatedAt)}</span>
                  </div>
                </div>

                <div className="chat-item-row">
                  {typingUsers.length > 0 ? (
                    <div className="chat-item-preview typing">
                      {typingUsers[0].mode === 'voice' ? 'записывает голосовое…' : 'печатает…'}
                    </div>
                  ) : (
                    <div className="chat-item-preview">{previewText}</div>
                  )}

                  <div className="chat-item-badges">
                    {chat.isPinned && <Pin size={14} className="chat-item-meta-icon" style={{ transform: 'rotate(35deg)' }} />}
                    {chat.unreadCount > 0 && (
                      <span className={`unread-badge ${chat.isMuted ? 'muted' : ''}`}>{chat.unreadCount}</span>
                    )}
                  </div>
                </div>
              </div>
            </button>
          );
        })}

        {q && searchUsers.length > 0 && (
          <>
            <div className="chat-list-section-label">Пользователи</div>
            {searchUsers.map((u) => (
              <button
                key={u.id}
                type="button"
                className="chat-item"
                onClick={() => onOpenUserChat(u.id)}
              >
                <Avatar name={u.name} src={u.avatarUrl} color={u.avatarColor} size={44} isOnline={u.isOnline} />
                <div className="chat-item-body">
                  <div className="chat-item-title">{u.name}</div>
                  <div className="chat-item-preview">
                    {u.username ? `@${u.username}` : u.email}
                  </div>
                </div>
              </button>
            ))}
          </>
        )}

        {q && filteredChats.length === 0 && searchUsers.length === 0 && (
          <div style={{ padding: 28, textAlign: 'center', color: 'var(--text-secondary)', fontSize: 13.5 }}>
            Ничего не найдено
          </div>
        )}
      </div>

      <button
        type="button"
        className="fab"
        title="Новый чат"
        onClick={() => onOpenModal('new-chat')}
      >
        <Edit3 size={22} />
      </button>
    </aside>
  );
}
