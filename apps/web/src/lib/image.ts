const MAX_EDGE = 1600;
const TARGET_BYTES = 1_500_000;

export async function compressMealImage(file: File): Promise<{ file: File; previewUrl: string }> {
  const bitmap = await createImageBitmap(file);
  const ratio = Math.min(1, MAX_EDGE / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * ratio);
  canvas.height = Math.round(bitmap.height * ratio);
  const context = canvas.getContext("2d");
  if (!context) throw new Error("画像を処理できませんでした");
  context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();

  let quality = 0.86;
  let blob = await toBlob(canvas, "image/webp", quality);
  while (blob.size > TARGET_BYTES && quality > 0.5) {
    quality -= 0.08;
    blob = await toBlob(canvas, "image/webp", quality);
  }

  const output = new File([blob], `${crypto.randomUUID()}.webp`, { type: "image/webp" });
  return { file: output, previewUrl: URL.createObjectURL(output) };
}

function toBlob(canvas: HTMLCanvasElement, type: string, quality: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("画像変換に失敗しました"))), type, quality);
  });
}

