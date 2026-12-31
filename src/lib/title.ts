/** 커버와 공유 카드 제목이 한눈에 읽히는 길이 */
export const MAX_DRIVE_TITLE_LENGTH = 30;

/** 앞뒤 공백과 줄바꿈을 정리한다. 빈 문자열은 시간대 자동 제목을 뜻한다. */
export function normalizeDriveTitle(title: string): string {
  return title.replace(/\s+/g, ' ').trim().slice(0, MAX_DRIVE_TITLE_LENGTH).trim();
}
