// Reusable Photo Upload Section with 2 options (Camera or Upload from Device)
'use client';

import React, { useEffect, useRef, useState } from 'react';
import {
  Camera,
  FolderOpen,
  Image as ImageIcon,
  RefreshCw,
  Star,
  Trash2,
  UploadCloud,
  X,
} from 'lucide-react';
import { toast } from 'react-hot-toast';
import type { ProductImage } from '@/types';
import type { PendingPhotoItem } from '@/lib/product-photo';
import { ProductPhotoThumb } from '@/components/products/ProductPhoto';
import { cn } from '@/utils/cn';

const ALLOWED_IMAGE_MIME_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const MAX_RAW_PHOTO_BYTES = 15 * 1024 * 1024;

interface DrivePhotoPickerSectionProps {
  title?: string;
  helperText?: string;
  existingImages: ProductImage[];
  pendingPhotos: PendingPhotoItem[];
  onExistingImagesChange: React.Dispatch<React.SetStateAction<ProductImage[]>>;
  onPendingPhotosChange: React.Dispatch<React.SetStateAction<PendingPhotoItem[]>>;
  showPrimaryToggle?: boolean;
}

export function DrivePhotoPickerSection({
  title = 'Item Photo',
  helperText = 'Upload JPEG, PNG, or WebP photos. Shown across the app where needed.',
  existingImages,
  pendingPhotos,
  onExistingImagesChange,
  onPendingPhotosChange,
  showPrimaryToggle = true,
}: DrivePhotoPickerSectionProps) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [showCameraModal, setShowCameraModal] = useState(false);
  const menuContainerRef = useRef<HTMLDivElement>(null);
  const deviceInputRef = useRef<HTMLInputElement>(null);
  const nativeCameraInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!menuOpen) return;
    const handleOutsideClick = (event: MouseEvent) => {
      if (
        menuContainerRef.current &&
        !menuContainerRef.current.contains(event.target as Node)
      ) {
        setMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutsideClick);
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, [menuOpen]);

  const appendFiles = (files: FileList | File[] | null) => {
    if (!files || files.length === 0) return;
    const hasPrimary =
      existingImages.some((img) => img.isPrimary) ||
      pendingPhotos.some((p) => p.isPrimary);

    const added: PendingPhotoItem[] = [];
    Array.from(files).forEach((file, idx) => {
      const normalizedType = file.type || 'image/jpeg';
      if (!ALLOWED_IMAGE_MIME_TYPES.has(normalizedType) && !normalizedType.startsWith('image/')) {
        toast.error(`${file.name}: Only JPEG, PNG, and WebP photos are allowed`);
        return;
      }
      if (file.size > MAX_RAW_PHOTO_BYTES) {
        toast.error(`${file.name}: Photo must be under 15 MB`);
        return;
      }
      added.push({
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}-${idx}`,
        file,
        previewUrl: URL.createObjectURL(file),
        isPrimary: !hasPrimary && added.length === 0,
      });
    });

    if (added.length > 0) {
      onPendingPhotosChange((prev) => [...prev, ...added]);
    }
  };

  const handleSetPrimary = (kind: 'existing' | 'pending', id: string) => {
    onExistingImagesChange((prev) =>
      prev.map((img) => ({
        ...img,
        isPrimary: kind === 'existing' && img.id === id,
      }))
    );
    onPendingPhotosChange((prev) =>
      prev.map((p) => ({
        ...p,
        isPrimary: kind === 'pending' && p.id === id,
      }))
    );
  };

  const handleRemoveExisting = (id: string) => {
    onExistingImagesChange((prev) => prev.filter((img) => img.id !== id));
  };

  const handleRemovePending = (id: string) => {
    onPendingPhotosChange((prev) => {
      const removed = prev.find((p) => p.id === id);
      if (removed) URL.revokeObjectURL(removed.previewUrl);
      return prev.filter((p) => p.id !== id);
    });
  };

  const handleOpenCameraOption = () => {
    setMenuOpen(false);
    if (
      typeof navigator !== 'undefined' &&
      typeof navigator.mediaDevices?.getUserMedia === 'function'
    ) {
      setShowCameraModal(true);
    } else {
      nativeCameraInputRef.current?.click();
    }
  };

  return (
    <div className="rounded-lg border border-[var(--color-border)] bg-[var(--color-ivory)]/40 p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <label className="label !mb-0 flex items-center gap-1.5">
            <ImageIcon className="w-4 h-4 text-[var(--color-antique-gold)]" />
            {title}{' '}
            <span className="font-normal text-[var(--color-charcoal-light)]">
              (Optional)
            </span>
          </label>
          <p className="text-xs text-[var(--color-charcoal-light)] mt-0.5">{helperText}</p>
        </div>

        <div className="relative shrink-0" ref={menuContainerRef}>
          <button
            type="button"
            onClick={() => setMenuOpen((prev) => !prev)}
            className="btn-secondary text-xs px-3 py-2"
          >
            <UploadCloud className="w-4 h-4" />
            Upload Photo
          </button>

          {menuOpen && (
            <div className="absolute right-0 mt-1.5 w-52 rounded-lg border border-[var(--color-border)] bg-white shadow-[var(--shadow-strong)] py-1.5 z-30">
              <button
                type="button"
                onClick={handleOpenCameraOption}
                className="w-full px-3.5 py-2 text-left text-xs font-medium text-[var(--color-charcoal)] hover:bg-[var(--color-ivory)] flex items-center gap-2.5"
              >
                <Camera className="w-4 h-4 text-[var(--color-antique-gold)]" />
                <span>Camera</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setMenuOpen(false);
                  deviceInputRef.current?.click();
                }}
                className="w-full px-3.5 py-2 text-left text-xs font-medium text-[var(--color-charcoal)] hover:bg-[var(--color-ivory)] flex items-center gap-2.5"
              >
                <FolderOpen className="w-4 h-4 text-[var(--color-antique-gold)]" />
                <span>Upload from Device</span>
              </button>
            </div>
          )}

          {/* Hidden input: upload from device */}
          <input
            ref={deviceInputRef}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            multiple
            className="hidden"
            onChange={(e) => {
              appendFiles(e.target.files);
              e.target.value = '';
            }}
          />

          {/* Hidden input fallback: device native camera capture */}
          <input
            ref={nativeCameraInputRef}
            type="file"
            accept="image/*"
            capture="environment"
            className="hidden"
            onChange={(e) => {
              appendFiles(e.target.files);
              e.target.value = '';
            }}
          />
        </div>
      </div>

      {(existingImages.length > 0 || pendingPhotos.length > 0) && (
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-1">
          {existingImages.map((img) => (
            <div
              key={img.id || img.driveFileId}
              className={cn(
                'rounded-lg border bg-white p-2 flex flex-col gap-1.5 relative',
                showPrimaryToggle && img.isPrimary
                  ? 'border-[var(--color-antique-gold)] ring-1 ring-[var(--color-antique-gold)]/30'
                  : 'border-[var(--color-border)]'
              )}
            >
              <div className="flex items-center justify-center">
                <ProductPhotoThumb
                  image={img}
                  alt={img.fileName || 'Item photo'}
                  size="lg"
                  className="w-full h-24"
                />
              </div>
              <div className="flex items-center justify-between gap-1">
                {showPrimaryToggle ? (
                  <button
                    type="button"
                    onClick={() => handleSetPrimary('existing', img.id)}
                    className={cn(
                      'text-[11px] flex items-center gap-1 font-medium',
                      img.isPrimary
                        ? 'text-[var(--color-antique-gold)]'
                        : 'text-[var(--color-charcoal-light)] hover:text-[var(--color-charcoal)]'
                    )}
                  >
                    <Star className={cn('w-3 h-3', img.isPrimary && 'fill-current')} />
                    {img.isPrimary ? 'Primary' : 'Set primary'}
                  </button>
                ) : (
                  <span className="text-[11px] text-[var(--color-charcoal-light)]">Saved</span>
                )}
                <button
                  type="button"
                  onClick={() => handleRemoveExisting(img.id)}
                  className="text-[var(--color-error)] p-0.5 hover:bg-red-50 rounded"
                  title="Remove photo"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          ))}

          {pendingPhotos.map((p) => (
            <div
              key={p.id}
              className={cn(
                'rounded-lg border bg-white p-2 flex flex-col gap-1.5 relative',
                showPrimaryToggle && p.isPrimary
                  ? 'border-[var(--color-antique-gold)] ring-1 ring-[var(--color-antique-gold)]/30'
                  : 'border-[var(--color-border)]'
              )}
            >
              <div className="relative w-full h-24 rounded-md overflow-hidden border border-[var(--color-border-light)] bg-[var(--color-ivory)]">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={p.previewUrl} alt={p.file.name} className="w-full h-full object-cover" />
                <span className="absolute top-1 left-1 px-1.5 py-0.5 rounded bg-black/65 text-white text-[10px]">
                  Pending Upload
                </span>
              </div>
              <div className="flex items-center justify-between gap-1">
                {showPrimaryToggle ? (
                  <button
                    type="button"
                    onClick={() => handleSetPrimary('pending', p.id)}
                    className={cn(
                      'text-[11px] flex items-center gap-1 font-medium',
                      p.isPrimary
                        ? 'text-[var(--color-antique-gold)]'
                        : 'text-[var(--color-charcoal-light)] hover:text-[var(--color-charcoal)]'
                    )}
                  >
                    <Star className={cn('w-3 h-3', p.isPrimary && 'fill-current')} />
                    {p.isPrimary ? 'Primary' : 'Set primary'}
                  </button>
                ) : (
                  <span className="text-[11px] text-[var(--color-charcoal-light)]">Ready</span>
                )}
                <button
                  type="button"
                  onClick={() => handleRemovePending(p.id)}
                  className="text-[var(--color-error)] p-0.5 hover:bg-red-50 rounded"
                  title="Remove photo"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {showCameraModal && (
        <CameraCaptureModal
          onClose={() => setShowCameraModal(false)}
          onCapture={(file) => {
            appendFiles([file]);
            setShowCameraModal(false);
          }}
          onUseNativeCapture={() => {
            setShowCameraModal(false);
            nativeCameraInputRef.current?.click();
          }}
        />
      )}
    </div>
  );
}

interface CameraCaptureModalProps {
  onClose: () => void;
  onCapture: (file: File) => void;
  onUseNativeCapture: () => void;
}

function CameraCaptureModal({
  onClose,
  onCapture,
  onUseNativeCapture,
}: CameraCaptureModalProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [facingMode, setFacingMode] = useState<'environment' | 'user'>('environment');
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let cancelled = false;

    const stopCurrent = () => {
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
      }
    };

    const startCamera = async () => {
      stopCurrent();
      setReady(false);
      setCameraError(null);
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { facingMode },
          audio: false,
        });
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play().catch(() => {});
        }
        setReady(true);
      } catch {
        if (!cancelled) {
          setCameraError(
            'Unable to access camera directly. Allow camera permission in browser settings or use device camera/file picker below.'
          );
        }
      }
    };

    startCamera();

    return () => {
      cancelled = true;
      stopCurrent();
    };
  }, [facingMode]);

  const handleTakePhoto = () => {
    const video = videoRef.current;
    if (!video || !video.videoWidth || !video.videoHeight) {
      toast.error('Camera feed is still starting, please wait a moment');
      return;
    }
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    canvas.toBlob(
      (blob) => {
        if (!blob) {
          toast.error('Failed to capture photo');
          return;
        }
        const file = new File([blob], `camera-photo-${Date.now()}.jpg`, {
          type: 'image/jpeg',
        });
        onCapture(file);
      },
      'image/jpeg',
      0.9
    );
  };

  return (
    <div
      className="fixed inset-0 z-[95] flex items-center justify-center bg-black/75 p-4"
      onClick={onClose}
    >
      <div
        className="bg-white rounded-xl shadow-[var(--shadow-strong)] max-w-lg w-full overflow-hidden flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-4 py-3 border-b border-[var(--color-border)]">
          <h3 className="font-heading font-semibold text-[var(--color-charcoal)] flex items-center gap-2">
            <Camera className="w-4 h-4 text-[var(--color-antique-gold)]" />
            Take Photo with Camera
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="btn-ghost p-1"
            aria-label="Close camera"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-4 bg-black/95 flex items-center justify-center min-h-[260px]">
          {cameraError ? (
            <div className="text-center space-y-3 p-4 text-white">
              <p className="text-sm text-white/90">{cameraError}</p>
              <button
                type="button"
                onClick={onUseNativeCapture}
                className="btn-primary text-xs"
              >
                <Camera className="w-4 h-4" />
                Open Device Camera App
              </button>
            </div>
          ) : (
            <video
              ref={videoRef}
              playsInline
              muted
              autoPlay
              className="max-h-[55vh] w-full rounded-lg object-contain bg-black"
            />
          )}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 border-t border-[var(--color-border)] bg-[var(--color-ivory)]/40">
          <button
            type="button"
            onClick={() =>
              setFacingMode((prev) => (prev === 'environment' ? 'user' : 'environment'))
            }
            className="btn-secondary text-xs px-3 py-1.5"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Switch Camera
          </button>
          <div className="flex items-center gap-2">
            <button type="button" onClick={onClose} className="btn-secondary text-xs px-3 py-1.5">
              Cancel
            </button>
            {!cameraError && (
              <button
                type="button"
                disabled={!ready}
                onClick={handleTakePhoto}
                className="btn-primary text-xs px-4 py-1.5"
              >
                <Camera className="w-4 h-4" />
                Capture Photo
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
