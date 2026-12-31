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

test('제목이 박힌 커버와 아닌 커버를 구분한다', () => {
  const titled = (name: string) => parseCoverFileName(name)?.titled;
  // 표시가 없던 예전 이름은 제목이 있는 카드다
  assert.equal(titled('drive-12-4x5-123456.jpg'), true);
  assert.equal(titled(coverFileName(12, '4:5', 1, false)), false);
  assert.equal(titled(coverFileName(12, '1:1', 1, true)), true);
  assert.equal(titled(coverFileName(12, '9:16', 1, true)), true);
});

test('홈 커버는 카드 전체가 보이는 높이다', () => {
  assert.equal(coverHeightFor(320, 1), 320);
  assert.equal(coverHeightFor(320, 4 / 5), 400);
  assert.equal(coverHeightFor(320, 9 / 16), 569);
});
