import React, { useCallback, useEffect, useRef, useState } from 'react';
import { api } from './api.js';
import { connectSocket, disconnectSocket } from './socket.js';
import { playNotifySound } from './utils.js';
import AuthScreen from './components/AuthScreen.jsx';
import Sidebar from './components/Sidebar.jsx';
import ChatWindow from './components/ChatWindow.jsx';
import { ChatContextMenu, MessageContextMenu } from './components/ContextMenu.jsx';
import {
  ChatInfoModal,
  FoldersModal,
  ForwardModal,
  NewChatModal,
  NewGroupModal,
  ProfileModal,
} from './components/Modals.jsx';
import MediaLightbox from './components/MediaLightbox.jsx';

export default function App() {
  const [authConfig, setAuthConfig] = useState(null);
  const [user, setUser] = useState(null);
  const [bootLoading, setBootLoading] = useState(true);

  const [chats, setChats] = useState([]);
  const [folders, setFolders] = useState([]);
  const [activeChatId, setActiveChatId] = useState(null);
  const [activeFolder, setActiveFolder] = useState('all');
  const [messages, setMessages] = useState([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [searchUsers, setSearchUsers] = useState([]);
  const [chatSearchQuery, setChatSearchQuery] = useState('');

  const [typingByChat, setTypingByChat] = useState({});
  const [replyTo, setReplyTo] = useState(null);
  const [editingMessage, setEditingMessage] = useState(null);
  const [forwardingMessage, setForwardingMessage] = useState(null);

  const [msgMenu, setMsgMenu] = useState(null);
  const [chatMenu, setChatMenu] = useState(null);
  const [modal, setModal] = useState(null);
  const [lightboxMedia, setLightboxMedia] = useState(null);
  const [toast, setToast] = useState('');

  const [theme, setTheme] = useState(() => localStorage.getItem('tp_theme') || 'dark');
  const [soundEnabled, setSoundEnabled] = useState(() => localStorage.getItem('tp_sound') !== '0');

  const activeChatIdRef = useRef(null);
  const userRef = useRef(null);
  const soundRef = useRef(soundEnabled);
  const typingTimeoutsRef = useRef({});
  const toastTimerRef = useRef(null);

  activeChatIdRef.current = activeChatId;
  userRef.current = user;
  soundRef.current = soundEnabled;

  useEffect(() => {
    document.documentElement.setAttribute('data-theme', theme);
    localStorage.setItem('tp_theme', theme);
  }, [theme]);

  useEffect(() => {
    localStorage.setItem('tp_sound', soundEnabled ? '1' : '0');
  }, [soundEnabled]);

  const showToast = useCallback((msg) => {
    setToast(msg);
    clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setToast(''), 2800);
  }, []);

  const sortChats = (list) =>
    [...list].sort((a, b) => {
      if (a.isPinned !== b.isPinned) return a.isPinned ? -1 : 1;
      const aTime = a.lastMessage?.createdAt || a.updatedAt || 0;
      const bTime = b.lastMessage?.createdAt || b.updatedAt || 0;
      return bTime - aTime;
    });

  const loadWorkspace = useCallback(async () => {
    const [chatRes, fldRes] = await Promise.all([api.listChats(), api.listFolders()]);
    setChats(sortChats(chatRes.chats || []));
    setFolders(fldRes.folders || []);
  }, []);

  // Initial boot
  useEffect(() => {
    (async () => {
      try {
        const cfg = await api.getAuthConfig();
        setAuthConfig(cfg);
      } catch {
        setAuthConfig({ googleEnabled: false, allowDemoAuth: true });
      }
      try {
        const { user: me } = await api.getMe();
        setUser(me);
        await loadWorkspace();
      } catch {
        setUser(null);
      } finally {
        setBootLoading(false);
      }
    })();
  }, [loadWorkspace]);

  // Global user search in sidebar
  useEffect(() => {
    if (!user || !searchQuery.trim()) {
      setSearchUsers([]);
      return;
    }
    const timer = setTimeout(() => {
      api.listUsers(searchQuery.trim()).then((d) => setSearchUsers(d.users || [])).catch(() => {});
    }, 180);
    return () => clearTimeout(timer);
  }, [searchQuery, user]);

  // Load messages when activeChat or chatSearch changes
  useEffect(() => {
    if (!user || !activeChatId) {
      setMessages([]);
      return;
    }
    let cancelled = false;
    api
      .listMessages(activeChatId, chatSearchQuery.trim())
      .then((d) => {
        if (cancelled) return;
        setMessages(d.messages || []);
        if (!chatSearchQuery.trim()) {
          api.markChatRead(activeChatId, Date.now()).catch(() => {});
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [activeChatId, chatSearchQuery, user]);

  // Socket.io real-time sync
  useEffect(() => {
    if (!user) return;
    const socket = connectSocket();

    const onChatUpdated = (summary) => {
      setChats((prev) => {
        const exists = prev.some((c) => c.id === summary.id);
        const next = exists ? prev.map((c) => (c.id === summary.id ? summary : c)) : [summary, ...prev];
        return sortChats(next);
      });
    };

    const onChatRemoved = ({ chatId }) => {
      setChats((prev) => prev.filter((c) => c.id !== chatId));
      if (activeChatIdRef.current === chatId) {
        setActiveChatId(null);
        setMessages([]);
      }
    };

    const onMessageNew = (msg) => {
      if (msg.chatId === activeChatIdRef.current) {
        setMessages((prev) => (prev.some((m) => m.id === msg.id) ? prev : [...prev, msg]));
        if (msg.senderId !== userRef.current?.id) {
          api.markChatRead(msg.chatId, msg.createdAt).catch(() => {});
        }
      }
      if (msg.senderId !== userRef.current?.id && msg.type !== 'system' && soundRef.current) {
        playNotifySound();
      }
    };

    const onMessageUpdated = (msg) => {
      if (msg.chatId === activeChatIdRef.current) {
        setMessages((prev) => prev.map((m) => (m.id === msg.id ? msg : m)));
      }
    };

    const onMessageDeleted = ({ chatId, messageId, scope }) => {
      if (chatId !== activeChatIdRef.current) return;
      if (scope === 'me') {
        setMessages((prev) => prev.filter((m) => m.id !== messageId));
      } else {
        setMessages((prev) =>
          prev.map((m) => (m.id === messageId ? { ...m, deletedForAll: true, text: '', reactions: [] } : m))
        );
      }
    };

    const onChatRead = ({ chatId, userId: readerId, readAt }) => {
      if (readerId === userRef.current?.id) return;
      setChats((prev) =>
        prev.map((c) =>
          c.id === chatId ? { ...c, peerLastReadAt: Math.max(c.peerLastReadAt || 0, readAt) } : c
        )
      );
    };

    const onPresence = ({ userId: targetId, isOnline, lastSeen }) => {
      setChats((prev) =>
        prev.map((c) => {
          const peer = c.peer && c.peer.id === targetId ? { ...c.peer, isOnline, lastSeen } : c.peer;
          const members = c.members
            ? c.members.map((m) => (m.id === targetId ? { ...m, isOnline, lastSeen } : m))
            : c.members;
          return {
            ...c,
            peer,
            members,
            onlineCount: members ? members.filter((m) => m.isOnline).length : c.onlineCount,
          };
        })
      );
    };

    const onTyping = ({ chatId, userId: typerId, userName, mode, isTyping }) => {
      const key = `${chatId}:${typerId}`;
      clearTimeout(typingTimeoutsRef.current[key]);
      setTypingByChat((prev) => {
        const copy = { ...prev };
        const chatMap = { ...(copy[chatId] || {}) };
        if (isTyping) {
          chatMap[typerId] = { userName, mode };
          copy[chatId] = chatMap;
        } else {
          delete chatMap[typerId];
          if (Object.keys(chatMap).length === 0) delete copy[chatId];
          else copy[chatId] = chatMap;
        }
        return copy;
      });
      if (isTyping) {
        typingTimeoutsRef.current[key] = setTimeout(() => {
          setTypingByChat((prev) => {
            const copy = { ...prev };
            if (!copy[chatId]) return prev;
            const chatMap = { ...copy[chatId] };
            delete chatMap[typerId];
            if (Object.keys(chatMap).length === 0) delete copy[chatId];
            else copy[chatId] = chatMap;
            return copy;
          });
        }, 4500);
      }
    };

    socket.on('chat:updated', onChatUpdated);
    socket.on('chat:removed', onChatRemoved);
    socket.on('message:new', onMessageNew);
    socket.on('message:updated', onMessageUpdated);
    socket.on('message:deleted', onMessageDeleted);
    socket.on('chat:read', onChatRead);
    socket.on('presence:update', onPresence);
    socket.on('typing:update', onTyping);

    return () => {
      socket.off('chat:updated', onChatUpdated);
      socket.off('chat:removed', onChatRemoved);
      socket.off('message:new', onMessageNew);
      socket.off('message:updated', onMessageUpdated);
      socket.off('message:deleted', onMessageDeleted);
      socket.off('chat:read', onChatRead);
      socket.off('presence:update', onPresence);
      socket.off('typing:update', onTyping);
    };
  }, [user]);

  // Update browser tab title with unread count
  useEffect(() => {
    const totalUnread = chats.reduce((sum, c) => sum + (c.isMuted ? 0 : c.unreadCount || 0), 0);
    document.title = totalUnread > 0 ? `(${totalUnread}) TelePulse` : 'TelePulse — Мессенджер';
  }, [chats]);

  const activeChat = chats.find((c) => c.id === activeChatId) || null;

  const handleLoggedIn = async (me) => {
    setUser(me);
    await loadWorkspace();
  };

  const handleLogout = async () => {
    await api.logout();
    disconnectSocket();
    setUser(null);
    setChats([]);
    setMessages([]);
    setActiveChatId(null);
  };

  const selectChat = (chatId) => {
    setActiveChatId(chatId);
    setReplyTo(null);
    setEditingMessage(null);
    setChatSearchQuery('');
  };

  const openUserChat = async (peerId) => {
    try {
      const { chat } = await api.openDirectChat(peerId);
      setChats((prev) => sortChats(prev.some((c) => c.id === chat.id) ? prev : [chat, ...prev]));
      selectChat(chat.id);
      setSearchQuery('');
      setModal(null);
    } catch (err) {
      showToast(err.message);
    }
  };

  const createGroup = async (payload) => {
    try {
      const { chat } = await api.createGroup(payload);
      setChats((prev) => sortChats([chat, ...prev.filter((c) => c.id !== chat.id)]));
      selectChat(chat.id);
    } catch (err) {
      showToast(err.message);
    }
  };

  const handleSendText = async (text) => {
    if (!activeChatId) return;
    try {
      await api.sendMessage(activeChatId, {
        type: 'text',
        text,
        replyToId: replyTo?.id || null,
      });
      setReplyTo(null);
    } catch (err) {
      showToast(err.message);
    }
  };

  const handleEditMessage = async (messageId, text) => {
    try {
      await api.editMessage(messageId, text);
      setEditingMessage(null);
    } catch (err) {
      showToast(err.message);
    }
  };

  const handleSendFile = async (file, caption = '') => {
    if (!activeChatId) return;
    const uploaded = await api.uploadFile(file);
    await api.sendMessage(activeChatId, {
      type: uploaded.kind === 'image' ? 'image' : uploaded.kind === 'voice' ? 'voice' : 'file',
      text: caption,
      attachmentUrl: uploaded.url,
      attachmentName: uploaded.name,
      attachmentSize: uploaded.size,
      attachmentMime: uploaded.mime,
      replyToId: replyTo?.id || null,
    });
    setReplyTo(null);
  };

  const handleSendVoice = async (file, durationSec) => {
    if (!activeChatId) return;
    const uploaded = await api.uploadFile(file, 'voice');
    await api.sendMessage(activeChatId, {
      type: 'voice',
      text: '',
      attachmentUrl: uploaded.url,
      attachmentName: uploaded.name,
      attachmentSize: uploaded.size,
      attachmentMime: uploaded.mime,
      durationSec,
      replyToId: replyTo?.id || null,
    });
    setReplyTo(null);
  };

  const handleTyping = (isTyping, mode = 'text') => {
    if (!activeChatId) return;
    const socket = connectSocket();
    socket.emit(isTyping ? 'typing:start' : 'typing:stop', { chatId: activeChatId, mode });
  };

  const handleToggleReaction = async (messageId, emoji) => {
    try {
      await api.toggleReaction(messageId, emoji);
    } catch (err) {
      showToast(err.message);
    }
  };

  const handlePinMessage = async (messageId) => {
    if (!activeChatId) return;
    try {
      await api.pinMessage(activeChatId, messageId);
      showToast(messageId ? 'Сообщение закреплено' : 'Сообщение откреплено');
    } catch (err) {
      showToast(err.message);
    }
  };

  const handleDeleteMessage = async (messageId, scope) => {
    try {
      await api.deleteMessage(messageId, scope);
    } catch (err) {
      showToast(err.message);
    }
  };

  const handleForward = async (targetChatIds) => {
    if (!forwardingMessage) return;
    try {
      await api.forwardMessage(forwardingMessage.id, targetChatIds);
      showToast('Сообщение переслано');
    } catch (err) {
      showToast(err.message);
    } finally {
      setForwardingMessage(null);
    }
  };

  const handleTogglePinChat = async (chat) => {
    try {
      await api.updateChat(chat.id, { isPinned: !chat.isPinned });
    } catch (err) {
      showToast(err.message);
    }
  };

  const handleToggleMuteChat = async (chat) => {
    try {
      await api.updateChat(chat.id, { isMuted: !chat.isMuted });
    } catch (err) {
      showToast(err.message);
    }
  };

  const handleDeleteChat = async (chat) => {
    try {
      await api.deleteChat(chat.id);
      setChats((prev) => prev.filter((c) => c.id !== chat.id));
      if (activeChatId === chat.id) setActiveChatId(null);
      showToast(chat.type === 'group' ? 'Вы покинули группу' : 'Чат удалён');
    } catch (err) {
      showToast(err.message);
    }
  };

  const reloadFolders = async () => {
    const res = await api.listFolders();
    setFolders(res.folders || []);
  };

  if (bootLoading) {
    return (
      <div className="auth-page">
        <div style={{ color: 'var(--text-secondary)', fontSize: 15 }}>Загрузка TelePulse…</div>
      </div>
    );
  }

  if (!user) {
    return <AuthScreen authConfig={authConfig} onLoggedIn={handleLoggedIn} />;
  }

  const canDeleteForAll = activeChat?.role === 'owner' || activeChat?.role === 'admin';

  return (
    <div className={`app-shell ${activeChatId ? 'chat-open' : ''}`}>
      <Sidebar
        user={user}
        chats={chats}
        folders={folders}
        activeChatId={activeChatId}
        activeFolder={activeFolder}
        onSelectFolder={setActiveFolder}
        onSelectChat={selectChat}
        onOpenUserChat={openUserChat}
        searchQuery={searchQuery}
        onSearchChange={setSearchQuery}
        searchUsers={searchUsers}
        typingByChat={typingByChat}
        theme={theme}
        onToggleTheme={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
        soundEnabled={soundEnabled}
        onToggleSound={() => setSoundEnabled((s) => !s)}
        onOpenModal={(m) => setModal(m)}
        onLogout={handleLogout}
        onChatContextMenu={(e, chat) => setChatMenu({ x: e.clientX, y: e.clientY, chat })}
      />

      <ChatWindow
        chat={activeChat}
        messages={messages}
        currentUser={user}
        typingUsers={Object.values(typingByChat[activeChatId] || {})}
        onBack={() => setActiveChatId(null)}
        onOpenInfo={() => activeChat && setModal('chat-info')}
        onSendText={handleSendText}
        onEditMessage={handleEditMessage}
        onSendFile={handleSendFile}
        onSendVoice={handleSendVoice}
        onTyping={handleTyping}
        onToggleReaction={handleToggleReaction}
        onForward={(msg) => setForwardingMessage(msg)}
        onPinMessage={handlePinMessage}
        onOpenContext={(e, message) => setMsgMenu({ x: e.clientX, y: e.clientY, message })}
        onOpenImage={setLightboxMedia}
        onSearchInChat={setChatSearchQuery}
        chatSearchQuery={chatSearchQuery}
        replyTo={replyTo}
        editingMessage={editingMessage}
        onSetReplyTo={(msg) => {
          setEditingMessage(null);
          setReplyTo(msg);
        }}
        onCancelReplyOrEdit={() => {
          setReplyTo(null);
          setEditingMessage(null);
        }}
        onError={showToast}
      />

      <MessageContextMenu
        menu={msgMenu}
        currentUserId={user.id}
        canDeleteForAll={canDeleteForAll}
        isPinned={activeChat?.pinnedMessage?.id === msgMenu?.message?.id}
        onClose={() => setMsgMenu(null)}
        onReact={handleToggleReaction}
        onReply={(msg) => { setEditingMessage(null); setReplyTo(msg); }}
        onForward={(msg) => setForwardingMessage(msg)}
        onEdit={(msg) => { setReplyTo(null); setEditingMessage(msg); }}
        onCopy={(txt) => {
          navigator.clipboard?.writeText(txt).catch(() => {});
          showToast('Скопировано');
        }}
        onPin={handlePinMessage}
        onDelete={handleDeleteMessage}
      />

      <ChatContextMenu
        menu={chatMenu}
        onClose={() => setChatMenu(null)}
        onTogglePin={handleTogglePinChat}
        onToggleMute={handleToggleMuteChat}
        onDeleteChat={handleDeleteChat}
      />

      {modal === 'new-chat' && (
        <NewChatModal
          onClose={() => setModal(null)}
          onSelectUser={openUserChat}
          onOpenGroup={() => setModal('new-group')}
        />
      )}

      {modal === 'new-group' && (
        <NewGroupModal onClose={() => setModal(null)} onCreate={createGroup} />
      )}

      {modal === 'profile' && (
        <ProfileModal
          user={user}
          onClose={() => setModal(null)}
          onSaved={(updated) => {
            setUser(updated);
            showToast('Профиль обновлён');
          }}
          onError={showToast}
        />
      )}

      {modal === 'chat-info' && activeChat && (
        <ChatInfoModal
          chat={activeChat}
          currentUser={user}
          onClose={() => setModal(null)}
          onChatUpdated={(updated) =>
            setChats((prev) => sortChats(prev.map((c) => (c.id === updated.id ? updated : c))))
          }
          onDeleteChat={handleDeleteChat}
        />
      )}

      {modal === 'folders' && (
        <FoldersModal
          folders={folders}
          chats={chats}
          onClose={() => setModal(null)}
          onFoldersChanged={reloadFolders}
        />
      )}

      {forwardingMessage && (
        <ForwardModal
          chats={chats}
          onClose={() => setForwardingMessage(null)}
          onForward={handleForward}
        />
      )}

      <MediaLightbox media={lightboxMedia} onClose={() => setLightboxMedia(null)} />

      {toast && <div className="toast">{toast}</div>}
    </div>
  );
}
