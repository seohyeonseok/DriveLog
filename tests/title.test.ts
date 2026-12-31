import assert from 'node:assert/strict';
import test from 'node:test';

import { MAX_DRIVE_TITLE_LENGTH, normalizeDriveTitle } from '../src/lib/title.ts';

test('제목의 앞뒤 공백과 줄바꿈을 정리한다', () => {
  assert.equal(normalizeDriveTitle('  점심\n  드라이브  '), '점심 드라이브');
  assert.equal(normalizeDriveTitle('   '), '');
});

test('제목은 커버에 맞는 길이로 제한한다', () => {
  assert.equal(normalizeDriveTitle('가'.repeat(40)).length, MAX_DRIVE_TITLE_LENGTH);
});
