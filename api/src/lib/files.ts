import {
  BlobSASPermissions,
  BlobServiceClient,
  ContainerClient,
  SASProtocol,
  StorageSharedKeyCredential,
  UserDelegationKey,
  generateBlobSASQueryParameters,
} from '@azure/storage-blob';
import { DefaultAzureCredential } from '@azure/identity';

/** Where attachment bytes live. Kept behind an interface so tests need no storage account. */
export interface FileStore {
  put(path: string, data: Uint8Array, contentType: string, disposition: string): Promise<void>;
  /** Deleting what is already gone is fine. */
  delete(path: string): Promise<void>;
  /** Deletes every file whose path starts with the prefix. */
  deleteAll(prefix: string): Promise<void>;
  /** A read-only link to one file, valid for the given minutes, optionally overriding how the browser treats it. */
  link(path: string, minutes: number, contentDisposition?: string): Promise<string>;
}

export const CONTAINER = 'attachments';
const HOUR = 3_600_000;

let container: ContainerClient | undefined;
let ready: Promise<unknown> | undefined;
let delegation: { key: UserDelegationKey; until: number } | undefined;

/**
 * The Functions host storage account, signed in with the managed identity in Azure.
 * Locally `AzureWebJobsStorage` is Azurite's connection string, which signs links with its account key.
 */
function blobs(): ContainerClient {
  if (!container) {
    const account = process.env.AzureWebJobsStorage__accountName;
    const service = account
      ? new BlobServiceClient(`https://${account}.blob.core.windows.net`, new DefaultAzureCredential())
      : BlobServiceClient.fromConnectionString(process.env.AzureWebJobsStorage ?? 'UseDevelopmentStorage=true');
    container = service.getContainerClient(CONTAINER);
    // Azure gets the container from Bicep; Azurite starts empty.
    ready = account ? Promise.resolve() : container.createIfNotExists();
  }
  return container;
}

async function delegationKey(service: BlobServiceClient) {
  const now = Date.now();
  // A key may last up to 7 days; take 8 hours and renew with 2 left, so every link outlives its key's renewal.
  if (!delegation || delegation.until - now < 2 * HOUR) {
    const until = now + 8 * HOUR;
    const key = await service.getUserDelegationKey(new Date(now - 5 * 60_000), new Date(until));
    delegation = { key, until };
  }
  return delegation.key;
}

const code = (err: unknown) => (err as { statusCode?: number }).statusCode;

export const blobFiles: FileStore = {
  async put(path, data, contentType, disposition) {
    const client = blobs();
    await ready;
    await client.getBlockBlobClient(path).uploadData(data, {
      blobHTTPHeaders: { blobContentType: contentType, blobContentDisposition: disposition, blobCacheControl: 'private, max-age=3600' },
    });
  },
  async delete(path) {
    try {
      await blobs().deleteBlob(path);
    } catch (err) {
      if (code(err) !== 404) throw err;
    }
  },
  async deleteAll(prefix) {
    const client = blobs();
    for await (const blob of client.listBlobsFlat({ prefix })) await this.delete(blob.name);
  },
  async link(path, minutes, contentDisposition) {
    const client = blobs();
    const blob = client.getBlobClient(path);
    const expiresOn = new Date(Date.now() + minutes * 60_000);
    const permissions = BlobSASPermissions.parse('r');
    if (client.credential instanceof StorageSharedKeyCredential) return blob.generateSasUrl({ permissions, expiresOn, contentDisposition });
    const service = new BlobServiceClient(client.url.replace(/\/[^/]+$/, ''), client.credential);
    const sas = generateBlobSASQueryParameters(
      { containerName: CONTAINER, blobName: path, permissions, expiresOn, protocol: SASProtocol.Https, contentDisposition },
      await delegationKey(service),
      client.accountName,
    );
    return `${blob.url}?${sas.toString()}`;
  },
};

/** In-memory FileStore for tests. */
export function memoryFiles(): FileStore & { stored: Map<string, { data: Uint8Array; contentType: string; disposition: string }> } {
  const stored = new Map<string, { data: Uint8Array; contentType: string; disposition: string }>();
  return {
    stored,
    put: async (path, data, contentType, disposition) => void stored.set(path, { data, contentType, disposition }),
    delete: async (path) => void stored.delete(path),
    deleteAll: async (prefix) => {
      for (const path of [...stored.keys()]) if (path.startsWith(prefix)) stored.delete(path);
    },
    link: async (path, minutes, contentDisposition) =>
      `https://files.test/${path}?minutes=${minutes}${contentDisposition ? `&rscd=${encodeURIComponent(contentDisposition)}` : ''}`,
  };
}
