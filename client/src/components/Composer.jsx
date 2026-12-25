import React, { useEffect, useRef, useState } from 'react';
import {
  Check,
  Mic,
  Paperclip,
  Send,
  Smile,
  Trash2,
  X,
} from 'lucide-react';
import { EMOJI_GROUPS, formatDuration } from '../utils.js';

export default function Composer({
  replyTo,
  editingMessage,
  onCancelReplyOrEdit,
  onSendText,
  onSaveEdit,
  onSendFile,
  onSendVoice,
  onTyping,
  onError,
}) {
  const [text, setText] = useState('');
  const [emojiOpen, setEmojiOpen] = useState(false);
  const [emojiTab, setEmojiTab] = useState(0);
  const [uploading, setUploading] = useState(false);
  const [recording, setRecording] = useState(false);
  const [recordSec, setRecordSec] = useState(0);

  const textareaRef = useRef(null);
  const fileInputRef = useRef(null);
  const emojiRef = useRef(null);
  const mediaRecorderRef = useRef(null);
  const recordChunksRef = useRef([]);
  const recordTimerRef = useRef(null);
  const recordStartRef = useRef(0);
  const cancelledRef = useRef(false);
  const typingTimerRef = useRef(null);

  useEffect(() => {
    if (editingMessage) {
      setText(editingMessage.text || '');
      setTimeout(() => textareaRef.current?.focus(), 20);
    }
  }, [editingMessage]);

  useEffect(() => {
    if (replyTo) {
      setTimeout(() => textareaRef.current?.focus(), 20);
    }
  }, [replyTo]);

  useEffect(() => {
    if (!emojiOpen) return;
    const onDocClick = (e) => {
      if (emojiRef.current && !emojiRef.current.contains(e.target)) {
        setEmojiOpen(false);
      }
    };
    document.addEventListener('mousedown', onDocClick);
    return () => document.removeEventListener('mousedown', onDocClick);
  }, [emojiOpen]);

  useEffect(() => {
    return () => {
      clearInterval(recordTimerRef.current);
      clearTimeout(typingTimerRef.current);
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
        cancelledRef.current = true;
        mediaRecorderRef.current.stop();
      }
    };
  }, []);

  const resizeTextarea = () => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 140)}px`;
  };

  useEffect(resizeTextarea, [text]);

  const emitTyping = (isTyping, mode = 'text') => {
    if (!onTyping) return;
    onTyping(isTyping, mode);
    clearTimeout(typingTimerRef.current);
    if (isTyping && mode === 'text') {
      typingTimerRef.current = setTimeout(() => onTyping(false, 'text'), 2200);
    }
  };

  const handleSubmit = async () => {
    const trimmed = text.trim();
    if (!trimmed) return;
    setEmojiOpen(false);
    emitTyping(false);

    if (editingMessage) {
      await onSaveEdit(editingMessage.id, trimmed);
      setText('');
      return;
    }

    setText('');
    await onSendText(trimmed);
  };

  const handleKeyDown = (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSubmit();
    } else if (e.key === 'Escape' && (replyTo || editingMessage)) {
      onCancelReplyOrEdit();
      setText('');
    }
  };

  const handleFileChange = async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setUploading(true);
    try {
      await onSendFile(file, text.trim());
      setText('');
    } catch (err) {
      onError?.(err.message);
    } finally {
      setUploading(false);
    }
  };

  const handlePaste = async (e) => {
    const items = Array.from(e.clipboardData?.items || []);
    const imgItem = items.find((i) => i.type.startsWith('image/'));
    if (imgItem) {
      const file = imgItem.getAsFile();
      if (file) {
        e.preventDefault();
        setUploading(true);
        try {
          await onSendFile(file, text.trim());
          setText('');
        } catch (err) {
          onError?.(err.message);
        } finally {
          setUploading(false);
        }
      }
    }
  };

  const startRecording = async () => {
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      onError?.('Ваш браузер не поддерживает запись голосовых сообщений.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mimeType = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
        ? 'audio/webm;codecs=opus'
        : MediaRecorder.isTypeSupported('audio/webm')
          ? 'audio/webm'
          : '';
      const recorder = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
      recordChunksRef.current = [];
      cancelledRef.current = false;
      recordStartRef.current = Date.now();
      setRecordSec(0);
      setRecording(true);
      emitTyping(true, 'voice');

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) recordChunksRef.current.push(ev.data);
      };

      recorder.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        clearInterval(recordTimerRef.current);
        emitTyping(false, 'voice');
        setRecording(false);
        const durationSec = Math.max(1, (Date.now() - recordStartRef.current) / 1000);
        if (cancelledRef.current || recordChunksRef.current.length === 0) return;

        const ext = recorder.mimeType.includes('ogg') ? 'ogg' : 'webm';
        const blob = new Blob(recordChunksRef.current, { type: recorder.mimeType || 'audio/webm' });
        const file = new File([blob], `voice-${Date.now()}.${ext}`, { type: blob.type });
        setUploading(true);
        try {
          await onSendVoice(file, durationSec);
        } catch (err) {
          onError?.(err.message);
        } finally {
          setUploading(false);
        }
      };

      mediaRecorderRef.current = recorder;
      recorder.start();
      recordTimerRef.current = setInterval(() => {
        setRecordSec(Math.floor((Date.now() - recordStartRef.current) / 1000));
      }, 250);
    } catch {
      onError?.('Нет доступа к микрофону. Разрешите микрофон в настройках браузера.');
    }
  };

  const stopRecording = (cancel = false) => {
    cancelledRef.current = cancel;
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    } else {
      setRecording(false);
      clearInterval(recordTimerRef.current);
    }
  };

  return (
    <div className="composer-wrap" ref={emojiRef}>
      {(replyTo || editingMessage) && (
        <div className="composer-banner">
          <div className="composer-banner-bar" />
          <div className="composer-banner-text">
            <div className="composer-banner-label">
              {editingMessage ? 'Редактирование сообщения' : `Ответ для ${replyTo.sender?.name || 'пользователя'}`}
            </div>
            <div className="composer-banner-sub">
              {editingMessage
                ? editingMessage.text
                : replyTo.text ||
                  (replyTo.type === 'image' ? '📷 Фото' : replyTo.type === 'voice' ? '🎤 Голосовое сообщение' : `📎 ${replyTo.attachmentName || 'Файл'}`)}
            </div>
          </div>
          <button
            type="button"
            className="icon-btn"
            onClick={() => {
              onCancelReplyOrEdit();
              if (editingMessage) setText('');
            }}
          >
            <X size={18} />
          </button>
        </div>
      )}

      {emojiOpen && (
        <div className="emoji-popover">
          <div className="emoji-tabs">
            {EMOJI_GROUPS.map((g, i) => (
              <button
                key={g.name}
                type="button"
                className={`emoji-tab ${emojiTab === i ? 'active' : ''}`}
                onClick={() => setEmojiTab(i)}
              >
                {g.name}
              </button>
            ))}
          </div>
          <div className="emoji-grid">
            {EMOJI_GROUPS[emojiTab].emojis.map((em, idx) => (
              <button
                key={`${em}-${idx}`}
                type="button"
                className="emoji-cell"
                onClick={() => {
                  setText((prev) => prev + em);
                  textareaRef.current?.focus();
                }}
              >
                {em}
              </button>
            ))}
          </div>
        </div>
      )}

      <div className="composer">
        <input
          ref={fileInputRef}
          type="file"
          hidden
          onChange={handleFileChange}
        />

        {recording ? (
          <>
            <button
              type="button"
              className="icon-btn danger"
              title="Отменить запись"
              onClick={() => stopRecording(true)}
            >
              <Trash2 size={20} />
            </button>
            <div className="recording-bar">
              <span className="recording-dot" />
              <span>Запись голосового… {formatDuration(recordSec)}</span>
            </div>
            <button
              type="button"
              className="send-btn recording"
              title="Отправить голосовое"
              onClick={() => stopRecording(false)}
            >
              <Send size={18} style={{ transform: 'translate(-1px, 1px)' }} />
            </button>
          </>
        ) : (
          <>
            <button
              type="button"
              className={`icon-btn ${emojiOpen ? 'active' : ''}`}
              title="Эмодзи"
              onClick={() => setEmojiOpen((v) => !v)}
            >
              <Smile size={22} />
            </button>

            <button
              type="button"
              className="icon-btn"
              title="Прикрепить фото или файл"
              disabled={uploading}
              onClick={() => fileInputRef.current?.click()}
            >
              <Paperclip size={21} />
            </button>

            <textarea
              ref={textareaRef}
              className="composer-input"
              rows={1}
              placeholder={uploading ? 'Загрузка файла…' : 'Сообщение…'}
              value={text}
              onChange={(e) => {
                setText(e.target.value);
                if (e.target.value.trim()) emitTyping(true, 'text');
                else emitTyping(false, 'text');
              }}
              onKeyDown={handleKeyDown}
              onPaste={handlePaste}
            />

            {text.trim() || editingMessage ? (
              <button
                type="button"
                className="send-btn"
                title={editingMessage ? 'Сохранить' : 'Отправить'}
                disabled={!text.trim() || uploading}
                onClick={handleSubmit}
              >
                {editingMessage ? <Check size={20} /> : <Send size={18} style={{ transform: 'translate(-1px, 1px)' }} />}
              </button>
            ) : (
              <button
                type="button"
                className="send-btn"
                title="Записать голосовое сообщение"
                disabled={uploading}
                onClick={startRecording}
              >
                <Mic size={20} />
              </button>
            )}
          </>
        )}
      </div>
    </div>
  );
}
