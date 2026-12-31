import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  DEFAULT_RECORD_SETTINGS,
  parseRecordSettings,
  serializeRecordSettings,
  toggleRecordMetric,
} from '../src/lib/recordSettings.ts';

test('저장된 설정이 없거나 깨지면 기본값으로 돌아간다', () => {
  assert.deepEqual(parseRecordSettings(null), DEFAULT_RECORD_SETTINGS);
  assert.deepEqual(parseRecordSettings('{깨짐'), DEFAULT_RECORD_SETTINGS);
  assert.deepEqual(parseRecordSettings('{"metrics":["nope"],"routeColor":"nope"}'), DEFAULT_RECORD_SETTINGS);
});

test('설정은 저장했다가 그대로 읽힌다', () => {
  const settings = { metrics: ['avg', 'distance', 'stopped'] as ['avg', 'distance', 'stopped'], routeColor: 'sky' as const };
  assert.deepEqual(parseRecordSettings(serializeRecordSettings(settings)), settings);
});

test('지표가 모자라거나 겹치면 기본 지표로 채워 3개를 만든다', () => {
  assert.deepEqual(parseRecordSettings('{"metrics":["stopped","stopped"],"routeColor":"mint"}'), {
    metrics: ['stopped', 'distance', 'elapsed'],
    routeColor: 'mint',
  });
});

test('새 지표를 고르면 가장 먼저 고른 것이 빠진다', () => {
  assert.deepEqual(toggleRecordMetric(['distance', 'elapsed', 'avg'], 'stopped'), [
    'elapsed',
    'avg',
    'stopped',
  ]);
});

test('고른 지표를 다시 누르면 맨 뒤로 옮겨 순서가 바뀐다', () => {
  assert.deepEqual(toggleRecordMetric(['distance', 'elapsed', 'avg'], 'distance'), [
    'elapsed',
    'avg',
    'distance',
  ]);
});
