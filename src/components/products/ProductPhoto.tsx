// Reusable Google Drive Product Photo Thumbnail + Lightbox Preview
'use client';

import React, { useEffect, useState } from 'react';
import { Download, Image as ImageIcon, Loader2, X, ZoomIn } from 'lucide-react';
import { toast } from 'react-hot-toast';
import { useAuth } from '@/context/AuthContext';
import {
  downloadProductPhotoFromDrive,
  fetchProductPhotoObjectUrl,
  getCachedProductPhotoUrl,
} from '@/lib/product-photo';
import { cn } from '@/utils/cn';

export interface ProductPhotoSource {
  driveFileId?: string;
  fileId?: string;
  fileName?: string;
  mimeType?: string;
}

interface ProductPhotoThumbProps {
  image?: ProductPhotoSource | null;
  alt: string;
  size?: 'xs' | 'sm' | 'md' | 'lg';
  className?: string;
  openLightboxOnClick?: boolean;
  showEmptyPlaceholder?: boolean;
  onClick?: (e: React.MouseEvent) => void;
}

const SIZE_CLASSES: Record<NonNullable<ProductPhotoThumbProps['size']>, string> = {
  xs: 'w-8 h-8 rounded',
  sm: 'w-10 h-10 rounded-md',
  md: 'w-12 h-12 rounded-lg',
  lg: 'w-20 h-20 rounded-lg',
};

export function ProductPhotoThumb({
  image,
  alt,
  size = 'sm',
  className,
  openLightboxOnClick = true,
  showEmptyPlaceholder = true,
  onClick,
}: ProductPhotoThumbProps) {
  const { firebaseUser } = useAuth();
  const fileId = (image?.driveFileId || image?.fileId || '').trim();
  const fileName = (image?.fileName || '').trim();
  const cacheKey = fileId || fileName;
  const hasSource = Boolean(cacheKey);

  const [fetched, setFetched] = useState<{ key: string; url: string | null } | null>(null);
  const [showLightbox, setShowLightbox] = useState(false);

  const cachedUrl = hasSource ? getCachedProductPhotoUrl(fileId, fileName) : null;
  const objectUrl = cachedUrl || (fetched?.key === cacheKey ? fetched.url : null);
  const loading = Boolean(hasSource && !cachedUrl && firebaseUser && fetched?.key !== cacheKey);

  useEffect(() => {
    if (!hasSource || cachedUrl || !firebaseUser) return;

    let active = true;
    fetchProductPhotoObjectUrl({ firebaseUser, fileId, fileName }).then((url) => {
      if (!active) return;
      setFetched({ key: cacheKey, url });
    });
    return () => {
      active = false;
    };
  }, [hasSource, cachedUrl, cacheKey, fileId, fileName, firebaseUser]);

  if (!hasSource) {
    if (!showEmptyPlaceholder) return null;
    return (
      <div
        className={cn(
          SIZE_CLASSES[size],
          'border border-dashed border-[var(--color-border)] bg-[var(--color-ivory)]/60 flex items-center justify-center text-[var(--color-charcoal-light)]/60 shrink-0',
          className
        )}
        title="No photo uploaded"
      >
        <ImageIcon className="w-4 h-4" />
      </div>
    );
  }

  const handleThumbClick = (e: React.MouseEvent) => {
    if (onClick) {
      onClick(e);
      return;
    }
    if (openLightboxOnClick && objectUrl) {
      e.stopPropagation();
      e.preventDefault();
      setShowLightbox(true);
    }
  };

  return (
    <>
      <div
        role={openLightboxOnClick || onClick ? 'button' : undefined}
        tabIndex={openLightboxOnClick || onClick ? 0 : undefined}
        onClick={handleThumbClick}
        onKeyDown={(e) => {
          if ((openLightboxOnClick || onClick) && (e.key === 'Enter' || e.key === ' ')) {
            e.preventDefault();
            e.stopPropagation();
            if (objectUrl) setShowLightbox(true);
          }
        }}
        className={cn(
          SIZE_CLASSES[size],
          'relative overflow-hidden border border-[var(--color-border)] bg-[var(--color-ivory)] flex items-center justify-center shrink-0 group',
          (openLightboxOnClick || onClick) && objectUrl && 'cursor-pointer hover:border-[var(--color-antique-gold)]',
          className
        )}
        title={objectUrl ? `${alt} (click to zoom)` : alt}
      >
        {loading ? (
          <Loader2 className="w-3.5 h-3.5 animate-spin text-[var(--color-antique-gold)]" />
        ) : objectUrl ? (
          <>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={objectUrl} alt={alt} className="w-full h-full object-cover" />
            {openLightboxOnClick && (
              <span className="absolute inset-0 bg-black/0 group-hover:bg-black/25 transition-colors flex items-center justify-center opacity-0 group-hover:opacity-100">
                <ZoomIn className="w-3.5 h-3.5 text-white drop-shadow" />
              </span>
            )}
          </>
        ) : (
          <ImageIcon className="w-4 h-4 text-[var(--color-charcoal-light)]/60" />
        )}
      </div>

      {showLightbox && objectUrl && (
        <ProductPhotoLightbox
          src={objectUrl}
          title={alt}
          fileId={fileId}
          fileName={fileName}
          onClose={() => setShowLightbox(false)}
        />
      )}
    </>
  );
}

interface ProductPhotoLightboxProps {
  src: string;
  title: string;
  fileId?: string;
  fileName?: string;
  onClose: () => void;
}

export function ProductPhotoLightbox({
  src,
  title,
  fileId,
  fileName,
  onClose,
}: ProductPhotoLightboxProps) {
  const { firebaseUser } = useAuth();
  const [downloading, setDownloading] = useState(false);

  const handleDownload = async (e: React.MouseEvent) => {
    e.stopPropagation();
    if (downloading) return;
    setDownloading(true);
    try {
      const res = await downloadProductPhotoFromDrive({
        firebaseUser,
        fileId,
        fileName,
      });
      if (!res.ok) {
        toast.error(res.error || 'Download failed');
      }
    } finally {
      setDownloading(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[90] flex items-center justify-center bg-black/75 p-4"
      onClick={(e) => {
        e.stopPropagation();
        onClose();
      }}
    >
      <div
        className="bg-white rounded-xl shadow-[var(--shadow-strong)] max-w-2xl w-full overflow-hidden flex flex-col max-h-[90vh]"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-4 py-3 border-b border-[var(--color-border)]">
          <div className="min-w-0">
            <h4 className="font-heading font-semibold text-[var(--color-charcoal)] truncate">
              {title}
            </h4>
            {fileName && (
              <p className="text-[11px] text-[var(--color-charcoal-light)] truncate">
                {fileName}
              </p>
            )}
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              disabled={downloading}
              onClick={handleDownload}
              className="btn-secondary text-xs px-2.5 py-1.5"
            >
              {downloading ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Download className="w-3.5 h-3.5" />
              )}
              Download
            </button>
            <button
              type="button"
              onClick={onClose}
              className="btn-ghost p-1"
              aria-label="Close photo preview"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>
        <div className="p-4 bg-[var(--color-ivory)]/40 flex items-center justify-center overflow-auto flex-1 min-h-0">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={src}
            alt={title}
            className="max-h-[70vh] w-auto max-w-full rounded-lg object-contain border border-[var(--color-border)] bg-white"
          />
        </div>
      </div>
    </div>
  );
}
