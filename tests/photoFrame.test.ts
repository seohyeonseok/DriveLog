import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  clampPhotoTransform,
  coverSize,
  DEFAULT_PHOTO_TRANSFORM,
  panPhoto,
  photoRect,
  pinchPhoto,
} from '../src/lib/photoFrame.ts';

const frame = { width: 320, height: 400 }; // 4:5 카드
const landscape = { width: 4000, height: 3000 };
const portrait = { width: 3000, height: 4000 };

const near = (actual: number, expected: number, tolerance = 0.001) =>
  assert.ok(Math.abs(actual - expected) <= tolerance, `${actual} ≉ ${expected}`);

test('cover 크기는 프레임을 빈틈없이 덮고 사진 비율을 지킨다', () => {
  const wide = coverSize(frame, landscape);
  near(wide.height, frame.height);
  near(wide.width / wide.height, landscape.width / landscape.height);
  assert.ok(wide.width >= frame.width);

  const tall = coverSize({ width: 320, height: 320 }, portrait);
  near(tall.width, 320);
  assert.ok(tall.height >= 320);
});

test('기본 변환은 사진을 가운데에 둔다', () => {
  const rect = photoRect(DEFAULT_PHOTO_TRANSFORM, frame, landscape);
  near(rect.left, (frame.width - rect.width) / 2);
  near(rect.top, 0);
});

test('드래그해도 빈 가장자리가 보이지 않는다', () => {
  // 가로 사진은 세로가 딱 맞아 위아래로 움직일 수 없고, 좌우는 끝에서 멈춘다
  const panned = panPhoto(DEFAULT_PHOTO_TRANSFORM, 10_000, 10_000, frame, landscape);
  const rect = photoRect(panned, frame, landscape);
  near(rect.left, 0);
  near(rect.top, 0);

  const other = panPhoto(DEFAULT_PHOTO_TRANSFORM, -10_000, -10_000, frame, landscape);
  const rect2 = photoRect(other, frame, landscape);
  near(rect2.left + rect2.width, frame.width);
  near(rect2.top + rect2.height, frame.height);
});

test('확대하면 딱 맞던 방향으로도 움직일 수 있다', () => {
  const zoomed = pinchPhoto(DEFAULT_PHOTO_TRANSFORM, 2, { x: 0, y: 0 }, frame, landscape);
  near(zoomed.scale, 2);
  const panned = panPhoto(zoomed, 0, 40, frame, landscape);
  assert.ok(panned.y > 0);
  const rect = photoRect(panned, frame, landscape);
  assert.ok(rect.top <= 0 && rect.top + rect.height >= frame.height);
});

test('배율은 1~3 사이로 가둔다', () => {
  near(pinchPhoto(DEFAULT_PHOTO_TRANSFORM, 10, { x: 0, y: 0 }, frame, portrait).scale, 3);
  near(pinchPhoto({ scale: 2, x: 0, y: 0 }, 0.1, { x: 0, y: 0 }, frame, portrait).scale, 1);
});

test('핀치 중심 아래의 지점이 제자리에 남는다', () => {
  const focal = { x: 80, y: -100 }; // 프레임 중심 기준 px
  const before = photoRect(DEFAULT_PHOTO_TRANSFORM, frame, portrait);
  const zoomed = pinchPhoto(DEFAULT_PHOTO_TRANSFORM, 2, focal, frame, portrait);
  const after = photoRect(zoomed, frame, portrait);
  // focal 지점이 사진 안에서 차지하는 비율이 확대 전후로 같다
  const ratioX = (frame.width / 2 + focal.x - before.left) / before.width;
  const ratioY = (frame.height / 2 + focal.y - before.top) / before.height;
  near((frame.width / 2 + focal.x - after.left) / after.width, ratioX);
  near((frame.height / 2 + focal.y - after.top) / after.height, ratioY);
});

test('프레임이 바뀌면(비율·레이아웃) 위치를 다시 가둔다', () => {
  const moved = panPhoto(DEFAULT_PHOTO_TRANSFORM, 10_000, 0, frame, landscape);
  assert.ok(moved.x > 0);
  // 필름 다이어리 안쪽처럼 더 넓은 프레임에서는 좌우 여유가 줄어든다
  const inset = { width: 300, height: 240 };
  const clamped = clampPhotoTransform(moved, inset, landscape);
  const rect = photoRect(clamped, inset, landscape);
  assert.ok(rect.left <= 0 && rect.left + rect.width >= inset.width);
  assert.ok(rect.top <= 0 && rect.top + rect.height >= inset.height);
});
