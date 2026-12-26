import fs from "node:fs";
import path from "node:path";

const CACHE_DIR = path.join(process.cwd(), "data", "gtfs-cache");
const DEFAULT_MAX_AGE_MS = 24 * 60 * 60 * 1000; // 24 hours

export type DownloadResult = {
  filePath: string;
  byteLength: number;
  downloadedAt: string;
  fromCache: boolean;
};

export async function downloadGtfsZip(params: {
  providerId: string;
  url: string;
  force?: boolean;
  maxAgeMs?: number;
}): Promise<DownloadResult> {
  fs.mkdirSync(CACHE_DIR, { recursive: true });
  const filePath = path.join(CACHE_DIR, `${params.providerId}.zip`);
  const maxAgeMs = params.maxAgeMs ?? DEFAULT_MAX_AGE_MS;

  if (!params.force && fs.existsSync(filePath)) {
    const stat = fs.statSync(filePath);
    if (stat.size > 100 && Date.now() - stat.mtimeMs < maxAgeMs) {
      return {
        filePath,
        byteLength: stat.size,
        downloadedAt: stat.mtime.toISOString(),
        fromCache: true,
      };
    }
  }

  const response = await fetch(params.url, {
    signal: AbortSignal.timeout(90_000),
    cache: "no-store",
  });

  if (!response.ok) {
    throw new Error(`GTFS download failed with HTTP ${response.status} from ${params.url}`);
  }

  const buffer = Buffer.from(await response.arrayBuffer());
  if (buffer.length < 100) {
    throw new Error(`Downloaded GTFS archive for ${params.providerId} is empty or invalid.`);
  }

  const tempPath = `${filePath}.tmp`;
  fs.writeFileSync(tempPath, buffer);
  fs.renameSync(tempPath, filePath);

  return {
    filePath,
    byteLength: buffer.length,
    downloadedAt: new Date().toISOString(),
    fromCache: false,
  };
}
