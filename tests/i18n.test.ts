import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import { test } from 'node:test';

import { createFormatter, formatDuration } from '../src/lib/format.ts';
import { latinDigits, resolveLocale } from '../src/lib/locale.ts';

const DIR = 'src/locales';
const jsonNames = (dir: string) =>
  readdirSync(dir)
    .filter((f) => f.endsWith('.json'))
    .sort();
const read = (path: string) => JSON.parse(readFileSync(path, 'utf8'));

function flatten(o: object, prefix = ''): [string, string][] {
  return Object.entries(o).flatMap(([k, v]): [string, string][] =>
    typeof v === 'string' ? [[prefix + k, v]] : flatten(v, `${prefix}${k}.`)
  );
}
const placeholders = (s: string) => (s.match(/%\{\w+\}/g) ?? []).sort();

test('모든 언어 파일의 키와 치환자가 en과 같고 빈 문구가 없다', () => {
  for (const dir of [DIR, `${DIR}/native`]) {
    const base = new Map(flatten(read(`${dir}/en.json`)));
    for (const file of jsonNames(dir)) {
      const entries = new Map(flatten(read(`${dir}/${file}`)));
      assert.deepEqual([...entries.keys()].sort(), [...base.keys()].sort(), `${dir}/${file}`);
      for (const [key, text] of entries) {
        assert.ok(text.trim(), `${dir}/${file} ${key}가 비어 있음`);
        assert.deepEqual(placeholders(text), placeholders(base.get(key)!), `${file} ${key}`);
      }
    }
  }
});

test('언어 파일은 권한 문구(native)와 index.ts에도 등록되어 있다', () => {
  assert.deepEqual(jsonNames(`${DIR}/native`), jsonNames(DIR));
  const index = readFileSync(`${DIR}/index.ts`, 'utf8');
  for (const file of jsonNames(DIR)) assert.ok(index.includes(`'./${file}'`), file);
});

const device = (languageTag: string, script: string | null = null) => ({
  languageTag,
  languageCode: languageTag.split('-')[0],
  languageScriptCode: script,
});

test('기기 언어 선택', () => {
  const supported = ['en', 'ko', 'pt', 'pt-BR', 'zh-Hant'];
  const pick = (...d: ReturnType<typeof device>[]) => resolveLocale(d, supported, 'en');
  assert.deepEqual(pick(device('ko-KR')), { language: 'ko', formatLocale: 'ko-KR' });
  assert.equal(pick(device('pt-BR')).language, 'pt-BR');
  assert.equal(pick(device('pt-PT')).language, 'pt');
  assert.equal(pick(device('zh-TW', 'Hant')).language, 'zh-Hant');
  assert.equal(pick(device('zh-HK')).language, 'zh-Hant');
  assert.equal(pick(device('zh-CN')).language, 'en');
  assert.equal(resolveLocale([device('zh-CN')], ['en', 'zh-Hans'], 'en').language, 'zh-Hans');
  // 옛 Android의 언어 코드와 서로 읽을 수 있는 언어
  assert.equal(resolveLocale([{ ...device('id-ID'), languageCode: 'in' }], ['en', 'id'], 'en').language, 'id');
  assert.equal(resolveLocale([device('nn-NO')], ['en', 'nb'], 'en').language, 'nb');
  // 첫 언어를 지원하지 않으면 다음 선호 언어
  assert.equal(pick(device('fr-FR'), device('ko-KR')).language, 'ko');
  assert.deepEqual(pick(device('fr-FR')), { language: 'en', formatLocale: 'en' });
});

test('지역별 숫자와 단위', () => {
  const make = (locale: string, units: 'metric' | 'imperial') =>
    createFormatter({ locale, units, uses24hourClock: true });
  assert.deepEqual(make('ko-KR', 'metric').distance(12_340), { value: '12.3', unit: 'km' });
  // 어느 언어에서나 숫자는 0-9
  assert.deepEqual(make('ar-EG', 'metric').speed(27.78), { value: '100', unit: 'km/h' });
  assert.match(make('th-TH', 'metric').year(new Date(2027, 0, 2).getTime()), /2027/);
  assert.deepEqual(make('de-DE', 'metric').distance(12_340), { value: '12,3', unit: 'km' });
  assert.deepEqual(make('en-US', 'imperial').distance(16_093.44), { value: '10.0', unit: 'mi' });
  assert.deepEqual(make('ko-KR', 'metric').speed(27.78), { value: '100', unit: 'km/h' });
  assert.deepEqual(make('en-US', 'imperial').speed(26.8224), { value: '60', unit: 'mph' });
});

test('12시간제와 24시간제', () => {
  const t = new Date(2026, 0, 1, 0, 5).getTime();
  const time = (uses24hourClock: boolean) =>
    createFormatter({ locale: 'en-US', units: 'metric', uses24hourClock }).time(t);
  assert.match(time(true), /^0?0:05$/);
  assert.match(time(false), /^12:05\sAM$/);
});

test('시간 길이', () => {
  assert.equal(formatDuration(3_909_000), '1:05:09');
  assert.equal(formatDuration(309_000), '5:09');
});

test('어느 문자의 숫자든 0-9로 바꾼다', () => {
  assert.equal(latinDigits('၉.၉ ၂၀၂၆ · ٣٫٥ · १२ · ១៧'), '9.9 2026 · 3.5 · 12 · 17');
  assert.equal(latinDigits('12월 5일'), '12월 5일');
});
