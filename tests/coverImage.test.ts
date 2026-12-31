import assert from 'node:assert/strict';
import { test } from 'node:test';

import { coverFileName, coverHeightFor, parseCoverFileName } from '../src/lib/coverImage.ts';

test('커버 파일 이름에서 주행 id와 비율을 되읽는다', () => {
  assert.deepEqual(parseCoverFileName(coverFileName(12, '4:5', 123456)), {
    driveId: 12,
    ratio: '4:5',
    aspect: 4 / 5,
    createdAt: 123456,
    titled: true,
  });
  assert.equal(parseCoverFileName('drive-12-4x5.jpg'), null);
  assert.equal(parseCoverFileName('other.jpg'), null);
});

test('홈에서 제목이 보이지 않는 커버를 구분한다', () => {
  const titled = (name: string) => parseCoverFileName(name)?.titled;
  // 표시가 없던 예전 이름은 제목이 있는 카드다
  assert.equal(titled('drive-12-4x5-123456.jpg'), true);
  assert.equal(titled(coverFileName(12, '4:5', 1, false)), false);
  assert.equal(titled(coverFileName(12, '1:1', 1, true)), true);
  // 9:16은 제목 줄이 잘려 나간다
  assert.equal(titled(coverFileName(12, '9:16', 1, true)), false);
});

test('홈 커버 높이는 카드 비율을 따르되 상한을 넘지 않는다', () => {
  assert.equal(coverHeightFor(320, 1), 320);
  assert.equal(coverHeightFor(320, 4 / 5), 400);
  // 9:16 카드는 온전히 보이면 피드가 너무 길어져 4:5 높이에서 가운데 기준으로 잘린다
  assert.equal(coverHeightFor(320, 9 / 16), 400);
});
