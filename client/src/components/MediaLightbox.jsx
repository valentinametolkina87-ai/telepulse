import React, { useEffect } from 'react';
import { Download, X } from 'lucide-react';

export default function MediaLightbox({ media, onClose }) {
  useEffect(() => {
    if (!media) return;
    const onKey = (e) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [media, onClose]);

  if (!media) return null;

  return (
    <div className="lightbox" onClick={onClose}>
      <div className="lightbox-actions" onClick={(e) => e.stopPropagation()}>
        <a className="icon-btn" href={media.src} download={media.name || true} title="Скачать">
          <Download size={20} />
        </a>
        <button type="button" className="icon-btn" onClick={onClose} title="Закрыть">
          <X size={22} />
        </button>
      </div>
      <img src={media.src} alt={media.name || 'Фото'} onClick={(e) => e.stopPropagation()} />
    </div>
  );
}
