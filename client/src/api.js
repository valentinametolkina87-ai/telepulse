async function request(url, options = {}) {
  const isFormData = options.body instanceof FormData;
  const headers = isFormData
    ? { ...(options.headers || {}) }
    : { 'Content-Type': 'application/json', ...(options.headers || {}) };

  const res = await fetch(url, {
    credentials: 'include',
    ...options,
    headers,
    body: isFormData || options.body === undefined ? options.body : JSON.stringify(options.body),
  });

  if (res.status === 204) return null;
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.error || `Ошибка запроса (${res.status})`);
    err.status = res.status;
    throw err;
  }
  return data;
}

export const api = {
  getAuthConfig: () => request('/api/auth/config'),
  getMe: () => request('/api/auth/me'),
  demoLogin: (payload) => request('/api/auth/demo', { method: 'POST', body: payload }),
  logout: () => request('/api/auth/logout', { method: 'POST' }),

  listUsers: (q = '') => request(`/api/users${q ? `?q=${encodeURIComponent(q)}` : ''}`),
  updateMe: (payload) => request('/api/users/me', { method: 'PATCH', body: payload }),

  listFolders: () => request('/api/folders'),
  createFolder: (payload) => request('/api/folders', { method: 'POST', body: payload }),
  updateFolder: (id, payload) => request(`/api/folders/${id}`, { method: 'PATCH', body: payload }),
  deleteFolder: (id) => request(`/api/folders/${id}`, { method: 'DELETE' }),

  listChats: () => request('/api/chats'),
  getChat: (chatId) => request(`/api/chats/${chatId}`),
  openDirectChat: (peerId) => request('/api/chats/direct', { method: 'POST', body: { peerId } }),
  createGroup: (payload) => request('/api/chats/group', { method: 'POST', body: payload }),
  updateChat: (chatId, payload) => request(`/api/chats/${chatId}`, { method: 'PATCH', body: payload }),
  deleteChat: (chatId) => request(`/api/chats/${chatId}`, { method: 'DELETE' }),
  addGroupMember: (chatId, userId) => request(`/api/chats/${chatId}/members`, { method: 'POST', body: { userId } }),
  removeGroupMember: (chatId, memberId) =>
    request(`/api/chats/${chatId}/members/${memberId}`, { method: 'DELETE' }),
  markChatRead: (chatId, readAt = Date.now()) =>
    request(`/api/chats/${chatId}/read`, { method: 'POST', body: { readAt } }),
  pinMessage: (chatId, messageId) => request(`/api/chats/${chatId}/pin`, { method: 'POST', body: { messageId } }),

  listMessages: (chatId, q = '') =>
    request(`/api/chats/${chatId}/messages${q ? `?q=${encodeURIComponent(q)}` : ''}`),
  sendMessage: (chatId, payload) => request(`/api/chats/${chatId}/messages`, { method: 'POST', body: payload }),
  editMessage: (messageId, text) => request(`/api/messages/${messageId}`, { method: 'PATCH', body: { text } }),
  deleteMessage: (messageId, scope = 'all') =>
    request(`/api/messages/${messageId}?scope=${scope}`, { method: 'DELETE' }),
  toggleReaction: (messageId, emoji) =>
    request(`/api/messages/${messageId}/reactions`, { method: 'POST', body: { emoji } }),
  forwardMessage: (messageId, targetChatIds) =>
    request('/api/messages/forward', { method: 'POST', body: { messageId, targetChatIds } }),

  uploadFile: (file, kind) => {
    const fd = new FormData();
    fd.append('file', file);
    if (kind) fd.append('kind', kind);
    return request('/api/upload', { method: 'POST', body: fd });
  },
};
