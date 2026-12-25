import React from 'react';
import { Bookmark, Users } from 'lucide-react';
import { getInitials } from '../utils.js';

export default function Avatar({
  name,
  src,
  color = '#2aabee',
  size = 44,
  isOnline = false,
  type = 'user',
  onClick,
}) {
  const fontSize = Math.round(size * 0.37);

  let content;
  if (type === 'saved') {
    content = <Bookmark size={Math.round(size * 0.48)} fill="#fff" color="#fff" />;
  } else if (src) {
    content = <img src={src} alt={name || 'avatar'} />;
  } else if (type === 'group') {
    content = name ? getInitials(name) : <Users size={Math.round(size * 0.46)} />;
  } else {
    content = getInitials(name);
  }

  return (
    <div
      className="avatar"
      onClick={onClick}
      style={{
        width: size,
        height: size,
        background: type === 'saved' ? 'linear-gradient(135deg, #37aee2, #1e96c8)' : color,
        fontSize,
        cursor: onClick ? 'pointer' : undefined,
      }}
    >
      {content}
      {isOnline && type !== 'saved' && type !== 'group' && (
        <span
          className="avatar-online-dot"
          style={{
            width: Math.max(10, Math.round(size * 0.26)),
            height: Math.max(10, Math.round(size * 0.26)),
          }}
        />
      )}
    </div>
  );
}
