import React, { useEffect } from 'react';
import { X } from 'lucide-react';
import { useWorkbookStore } from '../../store/useWorkbookStore';

export const ImageLightbox: React.FC = () => {
  const { lightboxSrc, setLightboxSrc } = useWorkbookStore();

  useEffect(() => {
    if (!lightboxSrc) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setLightboxSrc(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [lightboxSrc, setLightboxSrc]);

  if (!lightboxSrc) return null;

  return (
    <div
      onMouseDown={() => setLightboxSrc(null)}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-6 backdrop-blur-[2px]"
    >
      <button
        onClick={() => setLightboxSrc(null)}
        aria-label="Close image preview"
        className="absolute right-5 top-5 rounded-full bg-black/50 p-2 text-white hover:bg-black/75"
      >
        <X size={20} />
      </button>
      <img
        src={lightboxSrc}
        alt="Attachment preview"
        onMouseDown={(e) => e.stopPropagation()}
        className="animate-modal-pop max-h-[88vh] max-w-[90vw] rounded-xl object-contain shadow-2xl"
      />
    </div>
  );
};
