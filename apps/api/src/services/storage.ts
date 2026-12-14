import fs from 'node:fs';
import path from 'node:path';
import { env } from '../config/env.js';
import { isIncidentActive } from '../middleware/incidentSimulator.js';
import { serviceUnavailable } from '../utils/errors.js';

export class ObjectStorageService {
  private root: string;

  constructor(root = env.storageRoot) {
    this.root = root;
    fs.mkdirSync(this.root, { recursive: true });
  }

  resolveSafePath(storageKey: string): string {
    const clean = storageKey.replace(/^\/+/, '').replace(/\.\./g, '');
    const resolved = path.resolve(this.root, clean);
    if (!resolved.startsWith(this.root)) {
      throw new Error('Invalid storage key path traversal attempt');
    }
    return resolved;
  }

  async putObject(storageKey: string, data: Buffer): Promise<{ size: number; fullPath: string }> {
    const outage = await isIncidentActive('media_storage_outage');
    if (outage.enabled) {
      throw serviceUnavailable('Media object storage is temporarily unreachable (incident active)', 'STORAGE_OUTAGE');
    }
    const fullPath = this.resolveSafePath(storageKey);
    fs.mkdirSync(path.dirname(fullPath), { recursive: true });
    fs.writeFileSync(fullPath, data);
    return { size: data.byteLength, fullPath };
  }

  async getObjectStat(storageKey: string): Promise<{ exists: boolean; size: number; fullPath: string }> {
    const outage = await isIncidentActive('media_storage_outage');
    if (outage.enabled) {
      throw serviceUnavailable('Media object storage is temporarily unreachable (incident active)', 'STORAGE_OUTAGE');
    }
    const fullPath = this.resolveSafePath(storageKey);
    if (!fs.existsSync(fullPath)) {
      return { exists: false, size: 0, fullPath };
    }
    const stat = fs.statSync(fullPath);
    return { exists: true, size: stat.size, fullPath };
  }

  createReadStream(fullPath: string, options?: { start?: number; end?: number }) {
    return fs.createReadStream(fullPath, options);
  }
}

export const objectStorage = new ObjectStorageService();
