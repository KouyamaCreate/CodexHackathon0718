import { ApiException } from './http.ts';

const ALLOWED_TYPES = new Set(['image/jpeg', 'image/png', 'image/webp']);

function hasValidMagic(bytes: Uint8Array, mime: string): boolean {
  if (mime === 'image/jpeg') return bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  if (mime === 'image/png') return bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47;
  if (mime === 'image/webp') {
    return new TextDecoder().decode(bytes.slice(0, 4)) === 'RIFF'
      && new TextDecoder().decode(bytes.slice(8, 12)) === 'WEBP';
  }
  return false;
}

export async function validatedImageStream(
  request: Request,
  maxBytes: number,
): Promise<{ body: Uint8Array; mime: string; size: number }> {
  const mime = request.headers.get('content-type')?.split(';')[0].trim().toLowerCase() ?? '';
  if (!ALLOWED_TYPES.has(mime)) {
    throw new ApiException(415, 'UNSUPPORTED_IMAGE_TYPE', 'JPEG、PNG、WebPのみアップロードできます');
  }
  const declaredSize = Number(request.headers.get('content-length'));
  if (!Number.isFinite(declaredSize) || declaredSize <= 0) {
    throw new ApiException(400, 'CONTENT_LENGTH_REQUIRED', '画像サイズを確認できません');
  }
  if (declaredSize > maxBytes) {
    throw new ApiException(413, 'IMAGE_TOO_LARGE', `画像は${Math.floor(maxBytes / 1024 / 1024)}MB以下にしてください`);
  }
  if (!request.body) throw new ApiException(400, 'IMAGE_REQUIRED', '画像がありません');

  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let seen = 0;
  while (true) {
    const chunk = await reader.read();
    if (chunk.done) break;
    seen += chunk.value.length;
    if (seen > maxBytes) {
      await reader.cancel();
      throw new ApiException(413, 'IMAGE_TOO_LARGE', '画像サイズが上限を超えました');
    }
    chunks.push(chunk.value);
  }
  const body = new Uint8Array(seen);
  let offset = 0;
  for (const chunk of chunks) {
    body.set(chunk, offset);
    offset += chunk.length;
  }
  if (seen < 12 || !hasValidMagic(body.subarray(0, 12), mime)) {
    throw new ApiException(415, 'INVALID_IMAGE_BYTES', '画像ファイルの内容を確認できません');
  }
  return { body, mime, size: declaredSize };
}
