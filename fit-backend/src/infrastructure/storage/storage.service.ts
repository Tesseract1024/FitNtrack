import {
  BadRequestException,
  Injectable,
  InternalServerErrorException,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { createClient, SupabaseClient } from '@supabase/supabase-js';
import { AppConfigService } from '@/config/app-config.service';
import { newId } from '@/common/utils/token.util';

export const ALLOWED_IMAGE_TYPES: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/heic': 'heic',
};

export interface SignedUpload {
  path: string;
  uploadUrl: string;
  token: string;
  expiresInSeconds: number;
}

/**
 * Supabase Storage via the service-role key. The bucket is PRIVATE; clients
 * never talk to Storage with their own credentials. The flow is:
 *   1. client asks the API for a signed upload URL (we decide the path)
 *   2. client PUTs the file straight to Storage
 *   3. client confirms -> we persist the DB record
 *   4. reads go through short-lived signed URLs issued by the API
 *
 * Storage is OPTIONAL. With SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY unset the
 * service starts in a disabled state: everything else in the API works, and the
 * photo endpoints answer 503 with an actionable message instead of crashing at
 * boot. Reads of empty path lists still succeed, so check-ins without photo
 * questions are unaffected.
 */
@Injectable()
export class StorageService {
  private readonly logger = new Logger(StorageService.name);
  private readonly client: SupabaseClient | null;
  private readonly bucket: string;

  constructor(config: AppConfigService) {
    const { url, serviceRoleKey, storageBucket } = config.supabase;
    this.bucket = storageBucket;
    if (!config.isStorageConfigured || !url || !serviceRoleKey) {
      this.client = null;
      this.logger.warn(
        'SUPABASE_URL / SUPABASE_SERVICE_ROLE_KEY not set - photo uploads are disabled. ' +
          'Everything else works normally.',
      );
      return;
    }
    this.client = createClient(url, serviceRoleKey, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
  }

  get isConfigured(): boolean {
    return this.client !== null;
  }

  /** Throws a clear 503 rather than a null-dereference when storage is off. */
  private get bucketApi() {
    if (!this.client) {
      throw new ServiceUnavailableException(
        'File storage (photos and exercise files) is not configured on this server. Set SUPABASE_URL and ' +
          'SUPABASE_SERVICE_ROLE_KEY to enable uploads.',
      );
    }
    return this.client.storage.from(this.bucket);
  }

  buildObjectPath(clientId: string, folder: string, mimeType: string): string {
    const ext = ALLOWED_IMAGE_TYPES[mimeType];
    if (!ext) {
      throw new BadRequestException(
        `Unsupported file type ${mimeType}. Allowed: ${Object.keys(ALLOWED_IMAGE_TYPES).join(', ')}`,
      );
    }
    return `${clientId}/${folder}/${newId()}.${ext}`;
  }

  async createSignedUpload(path: string): Promise<SignedUpload> {
    const { data, error } = await this.bucketApi.createSignedUploadUrl(path);
    if (error || !data) {
      this.logger.error(`createSignedUploadUrl failed: ${error?.message}`);
      throw new InternalServerErrorException('Could not prepare upload');
    }
    return { path: data.path, uploadUrl: data.signedUrl, token: data.token, expiresInSeconds: 7200 };
  }

  /** [downloadAs] makes the link save the file under that name instead of opening it inline. */
  async getSignedReadUrl(path: string, expiresInSeconds = 3600, downloadAs?: string): Promise<string> {
    const { data, error } = await this.bucketApi.createSignedUrl(
      path,
      expiresInSeconds,
      downloadAs ? { download: downloadAs } : undefined,
    );
    if (error || !data) {
      this.logger.error(`createSignedUrl failed for ${path}: ${error?.message}`);
      throw new InternalServerErrorException('Could not create download link');
    }
    return data.signedUrl;
  }

  async getSignedReadUrls(paths: string[], expiresInSeconds = 3600): Promise<Map<string, string>> {
    const result = new Map<string, string>();
    if (paths.length === 0) return result;
    const { data, error } = await this.bucketApi.createSignedUrls(paths, expiresInSeconds);
    if (error || !data) {
      this.logger.error(`createSignedUrls failed: ${error?.message}`);
      throw new InternalServerErrorException('Could not create download links');
    }
    for (const item of data) {
      if (item.path && item.signedUrl) result.set(item.path, item.signedUrl);
    }
    return result;
  }

  /** Returns stored object metadata if it exists, or null when missing. */
  async getObjectInfo(path: string): Promise<{ size?: number; mimetype?: string } | null> {
    const dir = path.substring(0, path.lastIndexOf('/'));
    const file = path.substring(path.lastIndexOf('/') + 1);
    const { data, error } = await this.bucketApi.list(dir, { search: file });
    if (error) {
      this.logger.error(`list failed for ${path}: ${error.message}`);
      return null;
    }
    const found = (data ?? []).find((o: { name: string }) => o.name === file) as
      | { name: string; metadata?: Record<string, unknown> }
      | undefined;
    if (!found) return null;
    const size = typeof found.metadata?.size === 'number' ? found.metadata.size : undefined;
    const mimetype = typeof found.metadata?.mimetype === 'string' ? found.metadata.mimetype : undefined;
    return { size, mimetype };
  }

  /** Returns true when the object exists (used to confirm an upload finished). */
  async exists(path: string): Promise<boolean> {
    return (await this.getObjectInfo(path)) !== null;
  }

  async remove(paths: string[]): Promise<void> {
    if (paths.length === 0 || !this.client) return;
    const { error } = await this.bucketApi.remove(paths);
    if (error) this.logger.warn(`remove failed: ${error.message}`);
  }
}
