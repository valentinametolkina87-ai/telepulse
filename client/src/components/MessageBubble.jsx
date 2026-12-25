import React from 'react';
import {
  Check,
  CheckCheck,
  Download,
  FileText,
  Forward,
  MoreHorizontal,
  Reply,
  SmilePlus,
} from 'lucide-react';
import Avatar from './Avatar.jsx';
import VoicePlayer from './VoicePlayer.jsx';
import { formatFileSize, formatTime } from '../utils.js';

export default function MessageBubble({
  message,
  isOwn,
  isGroup,
  showAvatar,
  showSenderName,
  isRead,
  isHighlighted,
  currentUserId,
  onReply,
  onForward,
  onToggleReaction,
  onOpenContext,
  onJumpToMessage,
  onOpenImage,
}) {
  if (message.type === 'system') {
    return (
      <div className="system-message" id={`msg-${message.id}`}>
        <span>{message.text}</span>
      </div>
    );
  }

  return (
    <div
      id={`msg-${message.id}`}
      className={`msg-row ${isOwn ? 'out' : 'in'} ${isHighlighted ? 'highlighted' : ''}`}
      onContextMenu={(e) => {
        e.preventDefault();
        onOpenContext(e, message);
      }}
    >
      {isGroup && !isOwn && (
        showAvatar ? (
          <Avatar
            name={message.sender?.name}
            src={message.sender?.avatarUrl}
            color={message.sender?.avatarColor}
            size={34}
          />
        ) : (
          <div className="msg-avatar-spacer" />
        )
      )}

      <div className="msg-bubble">
        {!message.deletedForAll && (
          <div className="msg-quick-actions">
            <button
              type="button"
              className="msg-quick-btn"
              title="Реакция"
              onClick={() => onToggleReaction(message.id, '❤️')}
            >
              <SmilePlus size={15} />
            </button>
            <button
              type="button"
              className="msg-quick-btn"
              title="Ответить"
              onClick={() => onReply(message)}
            >
              <Reply size={15} />
            </button>
            <button
              type="button"
              className="msg-quick-btn"
              title="Переслать"
              onClick={() => onForward(message)}
            >
              <Forward size={15} />
            </button>
            <button
              type="button"
              className="msg-quick-btn"
              title="Ещё"
              onClick={(e) => onOpenContext(e, message)}
            >
              <MoreHorizontal size={15} />
            </button>
          </div>
        )}

        {isGroup && !isOwn && showSenderName && (
          <div className="msg-sender-name" style={{ color: message.sender?.avatarColor || 'var(--accent)' }}>
            {message.sender?.name}
          </div>
        )}

        {message.forwardedFromName && !message.deletedForAll && (
          <div className="msg-forward">
            <Forward size={12} />
            <span>Переслано от {message.forwardedFromName}</span>
          </div>
        )}

        {message.replyTo && !message.deletedForAll && (
          <div
            className="msg-reply"
            onClick={() => onJumpToMessage(message.replyTo.id)}
          >
            <div className="msg-reply-name">{message.replyTo.senderName}</div>
            <div className="msg-reply-text">{message.replyTo.text}</div>
          </div>
        )}

        {message.deletedForAll ? (
          <div className="msg-text deleted">Сообщение удалено</div>
        ) : (
          <>
            {message.type === 'image' && message.attachmentUrl && (
              <img
                className="msg-image"
                src={message.attachmentUrl}
                alt={message.attachmentName || 'Фото'}
                loading="lazy"
                onClick={() => onOpenImage({ src: message.attachmentUrl, name: message.attachmentName })}
              />
            )}

            {message.type === 'voice' && message.attachmentUrl && (
              <VoicePlayer id={message.id} src={message.attachmentUrl} durationSec={message.durationSec} />
            )}

            {message.type === 'file' && message.attachmentUrl && (
              <a
                className="msg-file"
                href={message.attachmentUrl}
                download={message.attachmentName || true}
                target="_blank"
                rel="noreferrer"
              >
                <div className="msg-file-icon">
                  <FileText size={20} />
                </div>
                <div className="msg-file-info">
                  <div className="msg-file-name">{message.attachmentName || 'Файл'}</div>
                  <div className="msg-file-size">{formatFileSize(message.attachmentSize)}</div>
                </div>
                <Download size={17} color="var(--text-secondary)" />
              </a>
            )}

            {message.text && <span className="msg-text">{message.text}</span>}
          </>
        )}

        <span className="msg-meta">
          {message.isEdited && !message.deletedForAll && <span>изм.</span>}
          <span>{formatTime(message.createdAt)}</span>
          {isOwn && !message.deletedForAll && (
            isRead ? <CheckCheck size={14} className="tick-read" /> : <Check size={14} />
          )}
        </span>

        {message.reactions && message.reactions.length > 0 && !message.deletedForAll && (
          <div className="msg-reactions">
            {message.reactions.map((r) => {
              const mine = r.userIds.includes(currentUserId);
              return (
                <button
                  key={r.emoji}
                  type="button"
                  className={`reaction-pill ${mine ? 'active' : ''}`}
                  onClick={() => onToggleReaction(message.id, r.emoji)}
                >
                  <span>{r.emoji}</span>
                  <span>{r.count}</span>
                </button>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
