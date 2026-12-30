import { describe, expect, it } from 'vitest';
import type { ImageMetadata } from 'astro';
import {
  buildGalleryItems,
  galleryImageLabel,
  galleryVideoDescription,
  galleryVideoLabel,
  videoMimeType,
} from './media-gallery';

function fakeImage(width: number, height: number): ImageMetadata {
  return {
    src: `/fake-${width}x${height}.png`,
    width,
    height,
    format: 'png',
  };
}

describe('media gallery helpers', () => {
  it('labels image roles and falls back to a photo number', () => {
    expect(galleryImageLabel('front', 1)).toBe('Show front view');
    expect(galleryImageLabel('rim', 2)).toBe('Show rim view');
    expect(galleryImageLabel('base', 3)).toBe('Show base view');
    expect(galleryImageLabel('lifestyle', 4)).toBe('Show lifestyle view');
    expect(galleryImageLabel(undefined, 5)).toBe('Show photo 5');
  });

  it('builds image controls only for available photos and adds video last', () => {
    const items = buildGalleryItems({
      title: 'Speckled Latte Mug',
      images: [
        {
          listingImageId: '9100000001',
          role: 'front',
          alt: 'Speckled Latte Mug, front',
          src: fakeImage(1200, 800),
          width: 1200,
          height: 800,
        },
        {
          listingImageId: '9100000002',
          role: 'rim',
          alt: 'Speckled Latte Mug, rim',
          src: fakeImage(1200, 800),
          width: 1200,
          height: 800,
        },
      ],
      video: {
        videoId: '9200000001',
        width: 640,
        height: 320,
        src: '/9200000001.mp4',
        poster: fakeImage(640, 320),
      },
    });

    expect(items.map((item) => item.kind)).toEqual(['image', 'image', 'video']);
    expect(items.map((item) => item.label)).toEqual([
      'Show front view',
      'Show rim view',
      'Play video',
    ]);
    expect(items[2]).toMatchObject({
      kind: 'video',
      description: galleryVideoDescription('Speckled Latte Mug'),
    });
  });

  it('omits the video item when no active video exists', () => {
    const items = buildGalleryItems({
      title: 'Sage Side Plate',
      images: [
        {
          listingImageId: '9100000071',
          role: 'front',
          alt: 'Sage Side Plate, front',
          src: fakeImage(1200, 800),
          width: 1200,
          height: 800,
        },
      ],
      video: null,
    });

    expect(items).toHaveLength(1);
    expect(items[0]?.kind).toBe('image');
    expect(galleryVideoLabel()).toBe('Play video');
  });

  it('maps video file extensions to MIME types', () => {
    expect(videoMimeType('data/fixtures/media/9200000001.mp4')).toBe('video/mp4');
    expect(videoMimeType('clip.webm')).toBe('video/webm');
    expect(videoMimeType('clip.mov')).toBe('video/quicktime');
  });
});
