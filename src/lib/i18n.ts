import { getCalendars, getLocales, useCalendars, useLocales } from 'expo-localization';
import { I18n } from 'i18n-js';

import { translations } from '@/locales';

import { createFormatter, dayPeriod, type Formatter } from './format';
import { resolveLocale } from './locale';

type Language = keyof typeof translations;
type Leaves<T> = {
  [K in keyof T & string]: T[K] extends string ? K : `${K}.${Leaves<T[K]>}`;
}[keyof T & string];
/** en.json에 있는 키만 쓸 수 있다 */
export type TranslationKey = Leaves<(typeof translations)['en']>;

export type Localized = {
  language: Language;
  t: (key: TranslationKey, params?: Record<string, string | number>) => string;
  fmt: Formatter;
};

const FALLBACK: Language = 'en';
const languages = Object.keys(translations) as Language[];

let cached: { key: string; value: Localized } | null = null;

function localize(
  locales: ReturnType<typeof getLocales>,
  calendars: ReturnType<typeof getCalendars>
): Localized {
  const { language, formatLocale } = resolveLocale(locales, languages, FALLBACK);
  const system = locales[0].measurementSystem;
  const units = system === 'us' || system === 'uk' ? 'imperial' : 'metric';
  const { uses24hourClock } = calendars[0];

  const key = [language, formatLocale, units, uses24hourClock].join('|');
  if (cached?.key !== key) {
    const i18n = new I18n(translations, {
      locale: language,
      defaultLocale: FALLBACK,
      enableFallback: true,
    });
    cached = {
      key,
      value: {
        language,
        t: (k, params) => i18n.t(k, params),
        fmt: createFormatter({ locale: formatLocale, units, uses24hourClock }),
      },
    };
  }
  return cached.value;
}

/** 화면용. 기기의 언어나 단위 설정이 바뀌면 다시 렌더링한다. */
export const useI18n = (): Localized => localize(useLocales(), useCalendars());

/** 컴포넌트 밖(알림 문구 등)에서 쓴다. */
export const getI18n = (): Localized => localize(getLocales(), getCalendars());

/** 마지막으로 쓴 언어. 글자를 그릴 때마다 기기에 물어보지 않으려고 따로 둔다. */
export const currentLanguage = () => (cached?.value ?? getI18n()).language;

/** 사용자가 붙인 제목이 없으면 출발 시각에 맞는 제목을 현재 언어로 만든다. */
export const driveTitle = (t: Localized['t'], drive: { title: string; startedAt: number }) =>
  drive.title || t(`driveTitle.${dayPeriod(drive.startedAt)}`);
