import React from 'react';
import {
  Bell,
  BellOff,
  Copy,
  Edit2,
  Forward,
  Pin,
  PinOff,
  Reply,
  Trash2,
} from 'lucide-react';
import { QUICK_REACTIONS } from '../utils.js';

export function MessageContextMenu({
  menu,
  currentUserId,
  canDeleteForAll,
  isPinned,
  onClose,
  onReact,
  onReply,
  onForward,
  onEdit,
  onCopy,
  onPin,
  onDelete,
}) {
  if (!menu) return null;
  const { x, y, message } = menu;
  const isOwn = message.senderId === currentUserId;
  const menuW = 246;
  const menuH = 320;
  const left = Math.min(x, window.innerWidth - menuW - 10);
  const top = Math.min(y, window.innerHeight - menuH - 10);

  return (
    <>
      <div className="context-backdrop" onClick={onClose} onContextMenu={(e) => { e.preventDefault(); onClose(); }} />
      <div className="context-menu" style={{ left: Math.max(8, left), top: Math.max(8, top) }}>
        {!message.deletedForAll && (
          <div className="context-reactions">
            {QUICK_REACTIONS.map((emoji) => (
              <button
                key={emoji}
                type="button"
                className="context-react-btn"
                onClick={() => {
                  onReact(message.id, emoji);
                  onClose();
                }}
              >
                {emoji}
              </button>
            ))}
          </div>
        )}

        {!message.deletedForAll && (
          <>
            <button type="button" className="menu-item" onClick={() => { onReply(message); onClose(); }}>
              <Reply size={16} />
              <span>Ответить</span>
            </button>
            <button type="button" className="menu-item" onClick={() => { onForward(message); onClose(); }}>
              <Forward size={16} />
              <span>Переслать</span>
            </button>
            {message.text && (
              <button type="button" className="menu-item" onClick={() => { onCopy(message.text); onClose(); }}>
                <Copy size={16} />
                <span>Копировать текст</span>
              </button>
            )}
            <button type="button" className="menu-item" onClick={() => { onPin(isPinned ? null : message.id); onClose(); }}>
              {isPinned ? <PinOff size={16} /> : <Pin size={16} />}
              <span>{isPinned ? 'Открепить' : 'Закрепить'}</span>
            </button>
            {isOwn && (
              <button type="button" className="menu-item" onClick={() => { onEdit(message); onClose(); }}>
                <Edit2 size={16} />
                <span>Редактировать</span>
              </button>
            )}
            <div className="menu-sep" />
          </>
        )}

        <button type="button" className="menu-item danger" onClick={() => { onDelete(message.id, 'me'); onClose(); }}>
          <Trash2 size={16} />
          <span>Удалить у себя</span>
        </button>

        {!message.deletedForAll && (isOwn || canDeleteForAll) && (
          <button type="button" className="menu-item danger" onClick={() => { onDelete(message.id, 'all'); onClose(); }}>
            <Trash2 size={16} />
            <span>Удалить у всех</span>
          </button>
        )}
      </div>
    </>
  );
}

export function ChatContextMenu({ menu, onClose, onTogglePin, onToggleMute, onDeleteChat }) {
  if (!menu) return null;
  const { x, y, chat } = menu;
  const left = Math.min(x, window.innerWidth - 220);
  const top = Math.min(y, window.innerHeight - 170);

  return (
    <>
      <div className="context-backdrop" onClick={onClose} onContextMenu={(e) => { e.preventDefault(); onClose(); }} />
      <div className="context-menu" style={{ left: Math.max(8, left), top: Math.max(8, top) }}>
        <button type="button" className="menu-item" onClick={() => { onTogglePin(chat); onClose(); }}>
          {chat.isPinned ? <PinOff size={16} /> : <Pin size={16} />}
          <span>{chat.isPinned ? 'Открепить чат' : 'Закрепить чат'}</span>
        </button>
        <button type="button" className="menu-item" onClick={() => { onToggleMute(chat); onClose(); }}>
          {chat.isMuted ? <Bell size={16} /> : <BellOff size={16} />}
          <span>{chat.isMuted ? 'Включить уведомления' : 'Выключить звук'}</span>
        </button>
        {chat.type !== 'saved' && (
          <>
            <div className="menu-sep" />
            <button type="button" className="menu-item danger" onClick={() => { onDeleteChat(chat); onClose(); }}>
              <Trash2 size={16} />
              <span>{chat.type === 'group' ? 'Покинуть группу' : 'Удалить чат'}</span>
            </button>
          </>
        )}
      </div>
    </>
  );
}
