// Client helpers for compressing, uploading, caching, and downloading Product Photos via Google Drive
import type { User as FirebaseUser } from 'firebase/auth';
import type { Product, ProductImage } from '@/types';

const ALLOWED_IMAGE_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);
const MAX_RAW_FILE_BYTES = 15 * 1024 * 1024;
const MAX_IMAGE_DIMENSION = 1400;
const SKIP_COMPRESS_THRESHOLD_BYTES = 350 * 1024;

export interface BillItemProductImage {
  fileId: string;
  fileName: string;
  mimeType?: string;
}

export interface PendingPhotoItem {
  id: string;
  file: File;
  previewUrl: string;
  isPrimary: boolean;
}

const resolvedPhotoUrls = new Map<string, string>();
const inFlightPhotoRequests = new Map<string, Promise<string | null>>();

function getPhotoCacheKey(fileId?: string, fileName?: string): string {
  return (fileId || '').trim() || (fileName || '').trim();
}

export interface GenericDriveImageRef {
  driveFileId: string;
  fileName?: string;
  mimeType?: string;
  isPrimary?: boolean;
}

export function getPrimaryProductImage(
  item?: { images?: GenericDriveImageRef[] } | null
): GenericDriveImageRef | null {
  const list = item?.images;
  if (!list || list.length === 0) return null;
  return list.find((img) => img.isPrimary) || list[0] || null;
}

export function toBillItemProductImage(
  product?: Pick<Product, 'images'> | null
): BillItemProductImage | undefined {
  const primary = getPrimaryProductImage(product);
  if (!primary?.driveFileId) return undefined;
  return {
    fileId: primary.driveFileId,
    fileName: primary.fileName || 'product-photo.jpg',
    mimeType: primary.mimeType || 'image/jpeg',
  };
}

function arrayBufferToBase64(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  const chunkSize = 0x8000;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
  }
  return btoa(binary);
}

async function blobToBase64(blob: Blob): Promise<string> {
  const buffer = await blob.arrayBuffer();
  return arrayBufferToBase64(buffer);
}

async function loadHtmlImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Invalid image file'));
    img.src = src;
  });
}

async function canvasToBlob(
  canvas: HTMLCanvasElement,
  mimeType: string,
  quality: number
): Promise<Blob | null> {
  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), mimeType, quality);
  });
}

export async function prepareProductPhotoForUpload(file: File): Promise<{
  base64: string;
  mimeType: string;
  fileName: string;
  size: number;
  previewBlob: Blob;
}> {
  if (!ALLOWED_IMAGE_TYPES.has(file.type)) {
    throw new Error(`${file.name}: Only JPEG, PNG, and WebP photos are supported`);
  }
  if (file.size > MAX_RAW_FILE_BYTES) {
    throw new Error(`${file.name}: Photo must be smaller than 15 MB`);
  }

  const tempUrl = URL.createObjectURL(file);
  try {
    const img = await loadHtmlImage(tempUrl);
    const width = img.naturalWidth || img.width;
    const height = img.naturalHeight || img.height;
    const maxDim = Math.max(width, height);

    if (file.size <= SKIP_COMPRESS_THRESHOLD_BYTES && maxDim <= MAX_IMAGE_DIMENSION) {
      const base64 = await blobToBase64(file);
      return {
        base64,
        mimeType: file.type,
        fileName: file.name,
        size: file.size,
        previewBlob: file,
      };
    }

    const scale = maxDim > MAX_IMAGE_DIMENSION ? MAX_IMAGE_DIMENSION / maxDim : 1;
    const targetW = Math.max(1, Math.round(width * scale));
    const targetH = Math.max(1, Math.round(height * scale));

    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      const base64 = await blobToBase64(file);
      return {
        base64,
        mimeType: file.type,
        fileName: file.name,
        size: file.size,
        previewBlob: file,
      };
    }

    ctx.drawImage(img, 0, 0, targetW, targetH);

    // Keep transparency when PNG is uploaded by encoding to WebP, otherwise JPEG for compact size
    const outputMime = file.type === 'image/png' ? 'image/webp' : 'image/jpeg';
    const compressedBlob = await canvasToBlob(canvas, outputMime, 0.82);

    if (!compressedBlob || (compressedBlob.size >= file.size && maxDim <= MAX_IMAGE_DIMENSION)) {
      const base64 = await blobToBase64(file);
      return {
        base64,
        mimeType: file.type,
        fileName: file.name,
        size: file.size,
        previewBlob: file,
      };
    }

    const base64 = await blobToBase64(compressedBlob);
    return {
      base64,
      mimeType: compressedBlob.type || outputMime,
      fileName: file.name,
      size: compressedBlob.size,
      previewBlob: compressedBlob,
    };
  } finally {
    URL.revokeObjectURL(tempUrl);
  }
}

export async function uploadProductPhotoToDrive(params: {
  firebaseUser: FirebaseUser | null;
  file: File;
  productCode?: string;
  filePrefix?: string;
  isPrimary?: boolean;
}): Promise<ProductImage> {
  const { firebaseUser, file, productCode, filePrefix = 'PRODUCT', isPrimary = false } = params;
  if (!firebaseUser) {
    throw new Error('Sign in required to upload product photos');
  }

  const prepared = await prepareProductPhotoForUpload(file);
  const idToken = await firebaseUser.getIdToken();

  const res = await fetch('/api/products/upload-photo', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${idToken}`,
    },
    body: JSON.stringify({
      fileName: prepared.fileName,
      mimeType: prepared.mimeType,
      imageBase64: prepared.base64,
      productCode: productCode || '',
      filePrefix,
    }),
  });

  const json = (await res.json().catch(() => null)) as {
    ok?: boolean;
    fileId?: string;
    fileName?: string;
    mimeType?: string;
    error?: string;
  } | null;

  if (!res.ok || !json?.ok || !json.fileId) {
    throw new Error(json?.error || `Photo upload failed (HTTP ${res.status})`);
  }

  const fileId = json.fileId;
  const finalName = json.fileName || prepared.fileName;
  const previewObjectUrl = URL.createObjectURL(prepared.previewBlob);
  resolvedPhotoUrls.set(getPhotoCacheKey(fileId, finalName), previewObjectUrl);

  return {
    id: fileId,
    fileName: finalName,
    driveFileId: fileId,
    driveUrl: `/api/products/photo?fileId=${encodeURIComponent(fileId)}`,
    mimeType: json.mimeType || prepared.mimeType,
    size: prepared.size,
    isPrimary,
    uploadedAt: new Date(),
    uploadedBy: firebaseUser.uid || '',
  };
}

export async function uploadPendingPhotosToDrive(params: {
  firebaseUser: FirebaseUser | null;
  existingImages: ProductImage[];
  pendingPhotos: PendingPhotoItem[];
  code?: string;
  filePrefix?: string;
}): Promise<ProductImage[]> {
  const { firebaseUser, existingImages, pendingPhotos, code, filePrefix = 'PRODUCT' } = params;
  const uploaded: ProductImage[] = [];
  for (const pending of pendingPhotos) {
    const img = await uploadProductPhotoToDrive({
      firebaseUser,
      file: pending.file,
      productCode: code,
      filePrefix,
      isPrimary: pending.isPrimary,
    });
    uploaded.push(img);
  }
  let combined = [...existingImages, ...uploaded];
  if (combined.length > 0 && !combined.some((img) => img.isPrimary)) {
    combined = combined.map((img, idx) => ({ ...img, isPrimary: idx === 0 }));
  }
  return combined;
}

export function getCachedProductPhotoUrl(fileId?: string, fileName?: string): string | null {
  const key = getPhotoCacheKey(fileId, fileName);
  if (!key) return null;
  return resolvedPhotoUrls.get(key) || null;
}

export async function fetchProductPhotoObjectUrl(params: {
  firebaseUser: FirebaseUser | null;
  fileId?: string;
  fileName?: string;
}): Promise<string | null> {
  const { firebaseUser, fileId, fileName } = params;
  const key = getPhotoCacheKey(fileId, fileName);
  if (!key || !firebaseUser) return null;

  const existing = resolvedPhotoUrls.get(key);
  if (existing) return existing;

  const pending = inFlightPhotoRequests.get(key);
  if (pending) return pending;

  const promise = (async () => {
    try {
      const idToken = await firebaseUser.getIdToken();
      const res = await fetch('/api/products/photo', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({
          fileId: fileId || '',
          fileName: fileName || '',
        }),
      });
      if (!res.ok) return null;
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      resolvedPhotoUrls.set(key, url);
      return url;
    } catch {
      return null;
    } finally {
      inFlightPhotoRequests.delete(key);
    }
  })();

  inFlightPhotoRequests.set(key, promise);
  return promise;
}

export async function downloadProductPhotoFromDrive(params: {
  firebaseUser: FirebaseUser | null;
  fileId?: string;
  fileName?: string;
}): Promise<{ ok: boolean; error?: string }> {
  const { firebaseUser, fileId, fileName } = params;
  if (!firebaseUser) {
    return { ok: false, error: 'Sign in required before downloading' };
  }
  try {
    const cachedUrl = getCachedProductPhotoUrl(fileId, fileName);
    let url = cachedUrl;
    if (!url) {
      url = await fetchProductPhotoObjectUrl({ firebaseUser, fileId, fileName });
    }
    if (!url) {
      return { ok: false, error: 'Product photo could not be loaded' };
    }
    const a = document.createElement('a');
    a.href = url;
    a.download = (fileName || 'product-photo.jpg').replace(/[<>:"/\\|?*]+/g, '-');
    document.body.appendChild(a);
    a.click();
    a.remove();
    return { ok: true };
  } catch {
    return { ok: false, error: 'Failed to download product photo' };
  }
}
