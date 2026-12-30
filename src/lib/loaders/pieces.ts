import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import type { Loader } from 'astro/loaders';
import { assertProductionCareConfirmations } from '../care-confirmation';
import { isKaraftProductionBuild } from '../legal';
import { mergePieces, mergedPieceData } from './merge-pieces';
import { readOverlayFiles } from './overlay-files';
import { readSnapshotFile, resolveSnapshotPath } from './snapshot';

export interface PiecesLoaderOptions {
  /** Directory of overlay markdown files, relative to the project root. */
  overlayBase?: string;
}

/**
 * Custom loader that merges the Etsy snapshot with editorial overlays (ADR 0001).
 */
export function piecesLoader(options: PiecesLoaderOptions = {}): Loader {
  const overlayBase = options.overlayBase ?? './src/content/pieces';

  return {
    name: 'pieces-snapshot-overlay',
    load: async ({
      store,
      parseData,
      renderMarkdown,
      generateDigest,
      logger,
      config,
      watcher,
    }) => {
      store.clear();

      const projectRoot = fileURLToPath(config.root);
      const overlayDirectory = path.resolve(projectRoot, overlayBase);
      const snapshotPath = resolveSnapshotPath(projectRoot);
      const snapshot = readSnapshotFile(snapshotPath);
      const overlays = await readOverlayFiles(overlayDirectory, projectRoot);

      // Fixture and non-production builds may keep unverified care flags.
      // Production builds require owner confirmation before those flags ship.
      if (isKaraftProductionBuild()) {
        assertProductionCareConfirmations(overlays);
      }

      if (overlays.length === 0) {
        logger.info(`No overlay directory at ${overlayBase}; pieces collection is empty.`);
      }

      const { published, unpublished } = mergePieces({
        snapshot,
        overlays,
        projectRoot,
      });

      for (const item of unpublished) {
        switch (item.reason) {
          case 'no-overlay':
            logger.info(
              `Listing ${item.listingId} has no overlay and is not published.`,
            );
            break;
          case 'unverified-listing-id':
            logger.warn(
              `Overlay ${item.slug} listing ID ${item.listingId} is unverified and is not published.`,
            );
            break;
          case 'retired':
            logger.info(
              `Overlay ${item.slug} listing ID ${item.listingId} is retired and is not published.`,
            );
            break;
          case 'private':
            logger.info(
              `Listing ${item.listingId} is private and is not published.`,
            );
            break;
          default: {
            const exhaustive: never = item.reason;
            throw new Error(`Unhandled unpublished reason: ${String(exhaustive)}`);
          }
        }
      }

      for (const piece of published) {
        const absolutePath = path.resolve(projectRoot, piece.filePath);
        const parsed = await parseData({
          id: piece.slug,
          data: mergedPieceData(piece),
          filePath: piece.filePath,
        });

        store.set({
          id: piece.slug,
          data: parsed,
          body: piece.raw,
          filePath: piece.filePath,
          digest: generateDigest(`${piece.raw}\n${JSON.stringify(parsed)}`),
          rendered: await renderMarkdown(piece.body, {
            fileURL: pathToFileURL(absolutePath),
          }),
        });
      }

      if (watcher) {
        watcher.add(snapshotPath);
        watcher.add(overlayDirectory);
      }
    },
  };
}
