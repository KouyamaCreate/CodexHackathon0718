import assert from 'node:assert/strict';
import test from 'node:test';
import { MockAiProvider } from '../src/providers/mock-ai.ts';

const provider = new MockAiProvider();

test('Mock解析は共通契約の1〜5品を返す', async () => {
  const analysis = await provider.analyzeMeal({ imageKey: 'original/session/demo.webp' });
  assert.ok(analysis.items.length >= 1 && analysis.items.length <= 5);
  assert.ok(analysis.items.every((item) => item.confidence >= 0 && item.confidence <= 1));
});

test('料理名を変更すると100g基準の別栄養値を返す', async () => {
  const pork = await provider.lookupNutrition({ name: '豚肉' });
  const chicken = await provider.lookupNutrition({ name: '鶏肉' });
  assert.notDeepEqual(pork.per100g, chicken.per100g);
  assert.equal(chicken.normalizedName, '鶏肉');
  assert.ok(chicken.sources.length > 0);
});

test('Mock画像編集はブラウザへ中継できるbase64 JSONを返す', async () => {
  const response = await provider.proxyImageEdit({
    imageKey: 'original/session/demo.webp',
    style: 'natural',
  });
  const body = await response.json() as { data: Array<{ b64_json: string }>; mock: boolean };
  assert.equal(response.status, 200);
  assert.equal(body.mock, true);
  assert.ok(body.data[0].b64_json.length > 20);
});
