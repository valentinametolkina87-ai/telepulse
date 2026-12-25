import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  ChevronDown,
  Info,
  Pin,
  Search,
  Upload,
  X,
} from 'lucide-react';
import Avatar from './Avatar.jsx';
import MessageBubble from './MessageBubble.jsx';
import Composer from './Composer.jsx';
import {
  formatDaySeparator,
  formatLastSeen,
  getMessagePreview,
  pluralize,
} from '../utils.js';

export default function ChatWindow({
  chat,
  messages,
  currentUser,
  typingUsers,
  onBack,
  onOpenInfo,
  onSendText,
  onEditMessage,
  onSendFile,
  onSendVoice,
  onTyping,
  onToggleReaction,
  onForward,
  onPinMessage,
  onOpenContext,
  onOpenImage,
  onSearchInChat,
  chatSearchQuery,
  replyTo,
  editingMessage,
  onSetReplyTo,
  onCancelReplyOrEdit,
  onError,
}) {
  const [searchOpen, setSearchOpen] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const [highlightedId, setHighlightedId] = useState(null);
  const [showScrollBtn, setShowScrollBtn] = useState(false);

  const scrollRef = useRef(null);
  const dragDepthRef = useRef(0);
  const lastChatIdRef = useRef(null);
  const prevLenRef = useRef(0);

  useEffect(() => {
    setSearchOpen(false);
  }, [chat?.id]);

  // Auto-scroll to bottom on chat switch or new message when near bottom
  useEffect(() => {
    const el = scrollRef.current;
    if (!el || !chat) return;

    const switchedChat = lastChatIdRef.current !== chat.id;
    const addedMessage = messages.length > prevLenRef.current;
    lastChatIdRef.current = chat.id;
    prevLenRef.current = messages.length;

    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    if (switchedChat || (addedMessage && distanceFromBottom < 260)) {
      requestAnimationFrame(() => {
        el.scrollTop = el.scrollHeight;
      });
    }
  }, [chat?.id, messages.length]);

  const handleScroll = () => {
    const el = scrollRef.current;
    if (!el) return;
    setShowScrollBtn(el.scrollHeight - el.scrollTop - el.clientHeight > 300);
  };

  const scrollToBottom = () => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: 'smooth' });
  };

  const jumpToMessage = (messageId) => {
    const node = document.getElementById(`msg-${messageId}`);
    if (!node) return;
    node.scrollIntoView({ behavior: 'smooth', block: 'center' });
    setHighlightedId(messageId);
    setTimeout(() => setHighlightedId(null), 1600);
  };

  if (!chat) {
    return (
      <main className="chat-panel">
        <div className="empty-state">
          <div className="empty-pill">Выберите чат, чтобы начать общение</div>
        </div>
      </main>
    );
  }

  let statusText = '';
  let statusClass = '';
  if (typingUsers && typingUsers.length > 0) {
    statusClass = 'typing';
    const first = typingUsers[0];
    if (chat.type === 'group') {
      statusText =
        first.mode === 'voice'
          ? `${first.userName} записывает голосовое…`
          : `${first.userName} печатает…`;
    } else {
      statusText = first.mode === 'voice' ? 'записывает голосовое…' : 'печатает…';
    }
  } else if (chat.type === 'saved') {
    statusText = 'Личные заметки и файлы';
  } else if (chat.type === 'group') {
    const membersLabel = pluralize(chat.memberCount, 'участник', 'участника', 'участников');
    statusText = chat.onlineCount > 1 ? `${membersLabel}, ${chat.onlineCount} в сети` : membersLabel;
  } else {
    statusClass = chat.peer?.isOnline ? 'online' : '';
    statusText = formatLastSeen(chat.peer?.lastSeen, chat.peer?.isOnline);
  }

  const onDragEnter = (e) => {
    e.preventDefault();
    dragDepthRef.current += 1;
    setDragOver(true);
  };
  const onDragLeave = (e) => {
    e.preventDefault();
    dragDepthRef.current -= 1;
    if (dragDepthRef.current <= 0) {
      dragDepthRef.current = 0;
      setDragOver(false);
    }
  };
  const onDrop = async (e) => {
    e.preventDefault();
    dragDepthRef.current = 0;
    setDragOver(false);
    const file = e.dataTransfer?.files?.[0];
    if (file) {
      try {
        await onSendFile(file, '');
      } catch (err) {
        onError?.(err.message);
      }
    }
  };

  return (
    <main
      className="chat-panel"
      onDragEnter={onDragEnter}
      onDragOver={(e) => e.preventDefault()}
      onDragLeave={onDragLeave}
      onDrop={onDrop}
    >
      {dragOver && (
        <div className="drop-overlay">
          <Upload size={42} color="var(--accent)" />
          <span>Отпустите файл, чтобы отправить</span>
        </div>
      )}

      <header className="chat-header">
        <button type="button" className="icon-btn chat-header-back" onClick={onBack} aria-label="Назад">
          <ArrowLeft size={21} />
        </button>

        <div className="chat-header-info" onClick={onOpenInfo}>
          <Avatar
            name={chat.title}
            src={chat.avatarUrl}
            color={chat.avatarColor}
            size={40}
            type={chat.type}
            isOnline={chat.type === 'direct' && chat.peer?.isOnline}
          />
          <div className="chat-header-text">
            <div className="chat-header-title">{chat.title}</div>
            <div className={`chat-header-sub ${statusClass}`}>{statusText}</div>
          </div>
        </div>

        <div className="chat-header-actions">
          <button
            type="button"
            className={`icon-btn ${searchOpen ? 'active' : ''}`}
            title="Поиск по сообщениям"
            onClick={() => {
              if (searchOpen) onSearchInChat('');
              setSearchOpen((v) => !v);
            }}
          >
            <Search size={19} />
          </button>
          <button type="button" className="icon-btn" title="Информация о чате" onClick={onOpenInfo}>
            <Info size={19} />
          </button>
        </div>
      </header>

      {searchOpen && (
        <div className="chat-search-bar">
          <Search size={16} color="var(--text-muted)" />
          <input
            className="input"
            style={{ padding: '7px 11px', flex: 1 }}
            placeholder="Поиск по сообщениям…"
            autoFocus
            value={chatSearchQuery}
            onChange={(e) => onSearchInChat(e.target.value)}
          />
          <button
            type="button"
            className="icon-btn"
            onClick={() => {
              onSearchInChat('');
              setSearchOpen(false);
            }}
          >
            <X size={18} />
          </button>
        </div>
      )}

      {chat.pinnedMessage && !searchOpen && (
        <div className="pinned-banner" onClick={() => jumpToMessage(chat.pinnedMessage.id)}>
          <div className="pinned-banner-bar" />
          <Pin size={15} color="var(--accent)" />
          <div className="pinned-banner-body">
            <div className="pinned-banner-label">Закреплённое сообщение</div>
            <div className="pinned-banner-text">{getMessagePreview(chat.pinnedMessage)}</div>
          </div>
          <button
            type="button"
            className="icon-btn"
            title="Открепить"
            onClick={(e) => {
              e.stopPropagation();
              onPinMessage(null);
            }}
          >
            <X size={16} />
          </button>
        </div>
      )}

      <div className="messages-scroll" ref={scrollRef} onScroll={handleScroll}>
        <div className="messages-inner">
          {messages.length === 0 && (
            <div className="system-message">
              <span>{chatSearchQuery ? 'По запросу ничего не найдено' : 'Сообщений пока нет. Напишите первым! 👋'}</span>
            </div>
          )}

          {messages.map((msg, idx) => {
            const prev = messages[idx - 1];
            const next = messages[idx + 1];
            const dayChanged = !prev || new Date(prev.createdAt).toDateString() !== new Date(msg.createdAt).toDateString();
            const isOwn = msg.senderId === currentUser.id;
            const showSenderName =
              chat.type === 'group' &&
              !isOwn &&
              (!prev || prev.type === 'system' || prev.senderId !== msg.senderId || dayChanged);
            const showAvatar =
              chat.type === 'group' &&
              !isOwn &&
              (!next || next.type === 'system' || next.senderId !== msg.senderId || new Date(next.createdAt).toDateString() !== new Date(msg.createdAt).toDateString());
            const isRead = isOwn && (chat.type === 'saved' || chat.peerLastReadAt >= msg.createdAt);

            return (
              <React.Fragment key={msg.id}>
                {dayChanged && (
                  <div className="day-separator">
                    <span>{formatDaySeparator(msg.createdAt)}</span>
                  </div>
                )}
                <MessageBubble
                  message={msg}
                  isOwn={isOwn}
                  isGroup={chat.type === 'group'}
                  showAvatar={showAvatar}
                  showSenderName={showSenderName}
                  isRead={isRead}
                  isHighlighted={highlightedId === msg.id}
                  currentUserId={currentUser.id}
                  onReply={onSetReplyTo}
                  onForward={onForward}
                  onToggleReaction={onToggleReaction}
                  onOpenContext={onOpenContext}
                  onJumpToMessage={jumpToMessage}
                  onOpenImage={onOpenImage}
                />
              </React.Fragment>
            );
          })}
        </div>
      </div>

      {showScrollBtn && (
        <button type="button" className="scroll-bottom-btn" onClick={scrollToBottom} title="Вниз">
          <ChevronDown size={22} />
        </button>
      )}

      <Composer
        replyTo={replyTo}
        editingMessage={editingMessage}
        onCancelReplyOrEdit={onCancelReplyOrEdit}
        onSendText={onSendText}
        onSaveEdit={onEditMessage}
        onSendFile={onSendFile}
        onSendVoice={onSendVoice}
        onTyping={onTyping}
        onError={onError}
      />
    </main>
  );
}
