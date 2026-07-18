import assert from 'node:assert/strict';
import test from 'node:test';
import { ApiException } from '../src/lib/http.ts';
import { validatedImageStream } from '../src/lib/uploads.ts';

function fragmentedRequest(bytes: Uint8Array, contentType: string): Request {
  let offset = 0;
  const body = new ReadableStream<Uint8Array>({
    pull(controller) {
      if (offset >= bytes.length) {
        controller.close();
        return;
      }
      controller.enqueue(bytes.slice(offset, Math.min(offset + 3, bytes.length)));
      offset += 3;
    },
  });
  return new Request('https://example.test/api/uploads', {
    method: 'POST',
    headers: { 'content-type': contentType, 'content-length': String(bytes.length) },
    body,
    duplex: 'half',
  } as RequestInit);
}

test('断片化されたJPEGストリームを検証後も欠損なく渡す', async () => {
  const bytes = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
  const result = await validatedImageStream(fragmentedRequest(bytes, 'image/jpeg'), 100);
  assert.deepEqual(new Uint8Array(await new Response(result.body).arrayBuffer()), bytes);
});

test('Content-Typeと実データが異なる画像を拒否する', async () => {
  const bytes = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0, 1, 2, 3, 4, 5, 6, 7]);
  await assert.rejects(
    () => validatedImageStream(fragmentedRequest(bytes, 'image/jpeg'), 100),
    (error: unknown) => error instanceof ApiException && error.code === 'INVALID_IMAGE_BYTES',
  );
});

test('宣言サイズが上限を超えた画像を早期拒否する', async () => {
  const bytes = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 1, 2, 3, 4, 5, 6, 7]);
  await assert.rejects(
    () => validatedImageStream(fragmentedRequest(bytes, 'image/jpeg'), 10),
    (error: unknown) => error instanceof ApiException && error.code === 'IMAGE_TOO_LARGE',
  );
});
