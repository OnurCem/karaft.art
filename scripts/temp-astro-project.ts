import { mkdir, readdir, symlink } from 'node:fs/promises';
import path from 'node:path';

/**
 * Astro writes the production content data store to `cacheDir`, which defaults
 * to `./node_modules/.astro`. Vite also caches under `./node_modules/.vite`.
 * Temp project copies must keep those directories local: a whole-tree
 * `node_modules` symlink would make concurrent builds share one store.
 */
export const LOCAL_NODE_MODULE_CACHE_DIRS = ['.astro', '.vite', '.cache'] as const;

const LOCAL_CACHE_DIR_SET = new Set<string>(LOCAL_NODE_MODULE_CACHE_DIRS);

export function astroDataStorePath(projectDir: string): string {
  return path.join(projectDir, 'node_modules/.astro/data-store.json');
}

export async function linkNodeModulesWithIsolatedCaches(
  repoRoot: string,
  projectDir: string,
): Promise<void> {
  const sourceModules = path.join(repoRoot, 'node_modules');
  const destModules = path.join(projectDir, 'node_modules');
  await mkdir(destModules, { recursive: true });

  const entries = await readdir(sourceModules);
  await Promise.all(
    entries.map(async (name) => {
      if (LOCAL_CACHE_DIR_SET.has(name)) {
        return;
      }
      await symlink(path.join(sourceModules, name), path.join(destModules, name));
    }),
  );

  await mkdir(path.join(destModules, '.astro'), { recursive: true });
}
