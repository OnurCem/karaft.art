import type { ImageMetadata } from 'astro';
import type { ImageRole } from './schemas/ids';

export interface GalleryImageSource {
  listingImageId: string;
  role?: ImageRole;
  alt: string;
  src: ImageMetadata;
  width: number | null;
  height: number | null;
}

export interface GalleryVideoSource {
  videoId: string;
  width: number;
  height: number;
  src: string;
  poster: ImageMetadata | null;
}

export interface GalleryImageItem {
  kind: 'image';
  id: string;
  index: number;
  role?: ImageRole;
  alt: string;
  src: ImageMetadata;
  width: number;
  height: number;
  label: string;
}

export interface GalleryVideoItem {
  kind: 'video';
  id: string;
  index: number;
  src: string;
  poster: ImageMetadata | null;
  width: number;
  height: number;
  label: string;
  description: string;
}

export type GalleryItem = GalleryImageItem | GalleryVideoItem;

const ROLE_LABELS: Record<ImageRole, string> = {
  front: 'Show front view',
  rim: 'Show rim view',
  base: 'Show base view',
  lifestyle: 'Show lifestyle view',
};

export function galleryImageLabel(role: ImageRole | undefined, photoNumber: number): string {
  if (role) {
    return ROLE_LABELS[role];
  }
  return `Show photo ${photoNumber}`;
}

export function galleryVideoLabel(): string {
  return 'Play video';
}

export function galleryVideoDescription(title: string): string {
  return `Silent studio video of ${title}.`;
}

export function videoMimeType(localPath: string): string {
  const lower = localPath.toLowerCase();
  if (lower.endsWith('.webm')) {
    return 'video/webm';
  }
  if (lower.endsWith('.mov')) {
    return 'video/quicktime';
  }
  return 'video/mp4';
}

/**
 * Build gallery frames from merged piece media. Controls exist only for
 * images that are present and for an active video supplied by the loader.
 */
export function buildGalleryItems(options: {
  title: string;
  images: GalleryImageSource[];
  video: GalleryVideoSource | null;
}): GalleryItem[] {
  const items: GalleryItem[] = options.images.map((image, index) => ({
    kind: 'image',
    id: image.listingImageId,
    index,
    ...(image.role ? { role: image.role } : {}),
    alt: image.alt,
    src: image.src,
    width: image.width ?? image.src.width,
    height: image.height ?? image.src.height,
    label: galleryImageLabel(image.role, index + 1),
  }));

  if (options.video) {
    items.push({
      kind: 'video',
      id: options.video.videoId,
      index: items.length,
      src: options.video.src,
      poster: options.video.poster,
      width: options.video.width,
      height: options.video.height,
      label: galleryVideoLabel(),
      description: galleryVideoDescription(options.title),
    });
  }

  return items;
}
