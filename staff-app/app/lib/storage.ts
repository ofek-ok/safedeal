import { del, get, head, list, put } from "@vercel/blob";

export type SafeDealBucket = {
  put(key: string, value: ArrayBuffer, options?: { httpMetadata?: { contentType: string }; customMetadata?: Record<string, string> }): Promise<unknown>;
  delete(key: string): Promise<void>;
  get(key: string): Promise<{ body: ReadableStream<Uint8Array> } | null>;
  head(key: string): Promise<{ customMetadata?: Record<string, string> } | null>;
};

async function resolveBlobPathname(key: string): Promise<string | null> {
  try {
    const listed = await list({ prefix: key, limit: 1 });
    return listed.blobs[0]?.pathname ?? null;
  } catch {
    return null;
  }
}

const files: SafeDealBucket = {
  async put(key, value, options) {
    return put(key, value, {
      access: "private",
      addRandomSuffix: false,
      allowOverwrite: true,
      contentType: options?.httpMetadata?.contentType,
    });
  },
  async delete(key) {
    try {
      await del(key);
    } catch {
      const resolved = await resolveBlobPathname(key);
      if (resolved) await del(resolved).catch(() => undefined);
    }
  },
  async get(key) {
    try {
      const result = await get(key, { access: "private" });
      if (result?.statusCode === 200 && result.stream) {
        return { body: result.stream };
      }
    } catch {
      // Fall through to prefix lookup for blobs previously uploaded with addRandomSuffix: true
    }

    const resolved = await resolveBlobPathname(key);
    if (!resolved) return null;
    try {
      const result = await get(resolved, { access: "private" });
      return result?.statusCode === 200 && result.stream ? { body: result.stream } : null;
    } catch {
      return null;
    }
  },
  async head(key) {
    try {
      await head(key);
      return { customMetadata: {} };
    } catch {
      const resolved = await resolveBlobPathname(key);
      if (!resolved) return null;
      try {
        await head(resolved);
        return { customMetadata: {} };
      } catch {
        return null;
      }
    }
  },
};

export function getFilesBucket() {
  return files;
}
