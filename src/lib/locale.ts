/**
 * 숫자는 0-9, 달력은 양력으로 통일한다. 리캡의 월 계산과 달력 화면이 양력이고,
 * 공유 카드와 영상의 숫자 글꼴에 0-9만 있다.
 */
export const formatTag = (locale: string) => `${locale.split('-u-')[0]}-u-ca-gregory-nu-latn`;

/** 기기의 언어 설정에서 앱이 쓸 언어를 고르는 순수 함수 */

export type DeviceLocale = {
  languageTag: string;
  languageCode: string | null;
  languageScriptCode: string | null;
};

/** 기기마다 다르게 부르는 언어 코드와, 번역은 없지만 서로 읽을 수 있는 언어 */
const ALIASES: Record<string, string> = {
  iw: 'he',
  in: 'id',
  tl: 'fil',
  no: 'nb',
  nn: 'nb',
  mo: 'ro',
  bs: 'hr',
  sh: 'hr',
};

/** 문자를 알려주지 않는 기기의 중국어. 번체를 쓰는 지역이 아니면 간체로 본다. */
function chineseScript(tag: string) {
  return /-(Hant|TW|HK|MO)\b/i.test(tag) ? 'zh-Hant' : 'zh-Hans';
}

/**
 * 기기의 선호 순서대로 지원 언어를 찾는다. 지역이나 문자까지 맞는 번역(pt-BR, zh-Hant)을
 * 언어만 맞는 번역(pt, zh)보다 먼저 고른다.
 */
export function resolveLocale<T extends string>(
  device: DeviceLocale[],
  supported: T[],
  fallback: T
): { language: T; formatLocale: string } {
  for (const d of device) {
    const language = d.languageTag.split('-')[0].toLowerCase();
    const candidates = [
      d.languageTag,
      d.languageScriptCode && `${language}-${d.languageScriptCode}`,
      language === 'zh' ? chineseScript(d.languageTag) : null,
      language,
      ALIASES[language],
    ];
    for (const c of candidates) {
      const match = supported.find((s) => s.toLowerCase() === c?.toLowerCase());
      // 숫자와 날짜는 지역까지 포함한 태그를 따른다 (en-GB와 en-US의 날짜 순서 등)
      if (match) return { language: match, formatLocale: d.languageTag };
    }
  }
  return { language: fallback, formatLocale: fallback };
}

const JOINED = ['ar', 'fa', 'ur'];
const TALL = ['th', 'lo', 'km', 'my', 'hi', 'mr', 'ne', 'bn', 'or', 'pa', 'gu', 'ta', 'te', 'kn', 'ml', 'si'];

/** 글자 모양의 갈래. joined: 이어 쓰는 글자, tall: 위아래로 부호가 붙는 글자 */
export const scriptOf = (language: string): 'plain' | 'joined' | 'tall' =>
  JOINED.includes(language) ? 'joined' : TALL.includes(language) ? 'tall' : 'plain';
