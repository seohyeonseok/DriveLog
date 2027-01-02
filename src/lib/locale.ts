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
    const candidates = [
      d.languageTag,
      d.languageScriptCode && `${d.languageCode}-${d.languageScriptCode}`,
      d.languageCode,
    ];
    for (const c of candidates) {
      const language = supported.find((s) => s.toLowerCase() === c?.toLowerCase());
      // 숫자와 날짜는 지역까지 포함한 태그를 따른다 (en-GB와 en-US의 날짜 순서 등)
      if (language) return { language, formatLocale: d.languageTag };
    }
  }
  return { language: fallback, formatLocale: fallback };
}
