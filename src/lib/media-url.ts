const videoModules = import.meta.glob<string>(
  [
    '/data/fixtures/media/**/*.{mp4,webm,mov}',
    '/data/media/**/*.{mp4,webm,mov}',
    '/data/etsy/**/*.{mp4,webm,mov}',
  ],
  {
    eager: true,
    query: '?url',
    import: 'default',
  },
);

function normalizeMediaKey(localPath: string): string {
  return `/${localPath.replace(/^\/+/, '')}`;
}

/** Resolve a snapshot `local_path` to a bundled asset URL. */
export function resolveVideoUrl(localPath: string): string {
  const url = videoModules[normalizeMediaKey(localPath)];
  if (!url) {
    throw new Error(`Video file is not available to the bundler: ${localPath}`);
  }
  return url;
}
