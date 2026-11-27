import { copyFileSync, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import type { GameState } from '@astra/shared';

export interface SaveFile { state: GameState; tokens: Record<string, string>; savedAt: number }

export class Store {
  private file: string;
  private lastS3Round = -1;
  constructor(private dir: string) {
    this.file = join(dir, 'save.json');
    mkdirSync(dir, { recursive: true });
  }
  load(): SaveFile | null {
    if (!existsSync(this.file)) return null;
    try { return JSON.parse(readFileSync(this.file, 'utf8')); } catch { return null; }
  }
  /** Keep the finished/abandoned game as save-<time>.json before a restart overwrites save.json. */
  archive(): string | null {
    if (!existsSync(this.file)) return null;
    const to = join(dirname(this.file), `save-${new Date().toISOString().replace(/[:.]/g, '-')}.json`);
    copyFileSync(this.file, to);
    return to;
  }
  save(data: SaveFile) {
    // write-then-rename so a crash mid-write never corrupts the last good save
    mkdirSync(dirname(this.file), { recursive: true }); // data/ may have been wiped (just reset) while running
    const tmp = this.file + '.tmp';
    writeFileSync(tmp, JSON.stringify(data));
    renameSync(tmp, this.file);
    void this.maybeBackup(data);
  }
  /** One S3 copy per round, when S3_BUCKET is configured. Never blocks or throws into the game loop. */
  private async maybeBackup(data: SaveFile) {
    const bucket = process.env.S3_BUCKET;
    if (!bucket || data.state.round === this.lastS3Round) return;
    this.lastS3Round = data.state.round;
    try {
      const { S3Client, PutObjectCommand } = await import('@aws-sdk/client-s3');
      const s3 = new S3Client({});
      const body = JSON.stringify(data);
      await s3.send(new PutObjectCommand({ Bucket: bucket, Key: 'astra-monopoly/latest.json', Body: body, ContentType: 'application/json' }));
      await s3.send(new PutObjectCommand({ Bucket: bucket, Key: `astra-monopoly/round-${data.state.round}.json`, Body: body, ContentType: 'application/json' }));
    } catch (e) {
      console.error('[s3] backup failed', (e as Error).message);
    }
  }
  /** Pull latest.json from S3 into the local save (used by `--restore-s3`). */
  async restoreFromS3(): Promise<boolean> {
    const bucket = process.env.S3_BUCKET;
    if (!bucket) return false;
    const { S3Client, GetObjectCommand } = await import('@aws-sdk/client-s3');
    const out = await new S3Client({}).send(new GetObjectCommand({ Bucket: bucket, Key: 'astra-monopoly/latest.json' }));
    const text = await out.Body!.transformToString();
    mkdirSync(dirname(this.file), { recursive: true });
    writeFileSync(this.file, text);
    return true;
  }
}
