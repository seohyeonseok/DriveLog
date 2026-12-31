/**
 * 공유 카드를 홈 커버로 쓸 때의 파일 이름과 표시 높이.
 * React Native 모듈을 import하지 않아 node --test로 직접 검증한다.
 * 비율을 파일 이름에 넣어 두면 홈에서 이미지 크기를 읽지 않고도 높이를 정할 수 있다.
 */

export const COVER_RATIOS = { '4:5': 4 / 5, '1:1': 1, '9:16': 9 / 16 } as const;
export type CoverRatio = keyof typeof COVER_RATIOS;

const ratioToken = (ratio: CoverRatio) => ratio.replace(':', 'x');

/** 같은 주행이라도 만들 때마다 이름이 달라져 이미지 캐시에 옛 커버가 남지 않는다. */
export const coverFileName = (driveId: number, ratio: CoverRatio, createdAt: number, showTitle = true) =>
  `drive-${driveId}-${ratioToken(ratio)}-${createdAt}${showTitle ? '' : '-notitle'}.jpg`;

export type CoverFile = {
  driveId: number;
  ratio: CoverRatio;
  aspect: number;
  createdAt: number;
  /** 이미지 안에 제목·날짜가 있는지. 없으면 홈이 따로 적고, 제목을 바꿔도 커버를 유지한다. */
  titled: boolean;
};

export function parseCoverFileName(name: string): CoverFile | null {
  const match = /^drive-(\d+)-(4x5|1x1|9x16)-(\d+)(-notitle)?\.jpg$/.exec(name);
  if (!match) return null;
  const ratio = match[2].replace('x', ':') as CoverRatio;
  return {
    driveId: Number(match[1]),
    ratio,
    aspect: COVER_RATIOS[ratio],
    createdAt: Number(match[3]),
    titled: !match[4],
  };
}

/** 숫자나 제목이 잘리지 않게 9:16 카드도 전체를 보여준다 */
export const coverHeightFor = (width: number, aspect: number) => Math.round(width / aspect);
