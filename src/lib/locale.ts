/**
 * 숫자는 0-9, 달력은 양력으로 통일한다. 리캡의 월 계산과 달력 화면이 양력이고,
 * 공유 카드와 영상의 숫자 글꼴에 0-9만 있다.
 */
export const formatTag = (locale: string) => `${locale.split('-u-')[0]}-u-ca-gregory-nu-latn`;

/** 0이 놓인 자리. 아랍, 페르시아, 인도계, 타이, 라오, 티베트, 미얀마, 크메르 숫자 */
const ZEROS = [
  0x660, 0x6f0, 0x966, 0x9e6, 0xa66, 0xae6, 0xb66, 0xbe6, 0xc66, 0xce6, 0xd66, 0xe50, 0xed0, 0xf20, 0x1040, 0x17e0,
];

/** nu-latn을 따르지 않는 기기가 있어(iOS의 미얀마어) 만들어진 글자에서 한 번 더 0-9로 바꾼다 */
export const latinDigits = (text: string) =>
  text
    .replace(/\p{Nd}/gu, (c) => {
      const code = c.codePointAt(0)!;
      const zero = ZEROS.find((z) => code >= z && code < z + 10);
      return zero === undefined ? c : String(code - zero);
    })
    .replace(/٫/g, '.')
    .replace(/٬/g, ',');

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

const LINE: Record<string, number> = { ur: 2.2, my: 1.85, km: 1.75 };

/** 부호가 잘리지 않으려면 줄 높이가 글자 크기의 몇 배여야 하는지. 0이면 따로 맞추지 않는다. */
export const minLineHeight = (language: string) => LINE[language] ?? (scriptOf(language) === 'tall' ? 1.5 : 0);
