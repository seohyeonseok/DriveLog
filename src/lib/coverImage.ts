/**
 * 공유 카드를 홈 커버로 쓸 때의 파일 이름과 표시 높이.
 * React Native 모듈을 import하지 않아 node --test로 직접 검증한다.
 * 비율을 파일 이름에 넣어 두면 홈에서 이미지 크기를 읽지 않고도 높이를 정할 수 있다.
 */

export const COVER_RATIOS = { '4:5': 4 / 5, '1:1': 1, '9:16': 9 / 16 } as const;
export type CoverRatio = keyof typeof COVER_RATIOS;

/** 홈 피드에서 커버가 차지할 최대 높이 (너비 대비). 4:5 카드는 온전히, 9:16은 가운데만 보인다. */
export const MAX_COVER_HEIGHT_RATIO = 1.25;

const ratioToken = (ratio: CoverRatio) => ratio.replace(':', 'x');

/** 같은 주행이라도 만들 때마다 이름이 달라져 이미지 캐시에 옛 커버가 남지 않는다. */
export const coverFileName = (driveId: number, ratio: CoverRatio, createdAt: number, showTitle = true) =>
  `drive-${driveId}-${ratioToken(ratio)}-${createdAt}${showTitle ? '' : '-notitle'}.jpg`;

export type CoverFile = {
  driveId: number;
  ratio: CoverRatio;
  aspect: number;
  createdAt: number;
  /** 홈에 보이는 이미지 안에 제목·날짜가 있는지. 없으면 홈이 따로 적는다. */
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
    // 9:16은 홈에서 위아래가 잘려 카드에 적힌 제목이 보이지 않는다
    titled: !match[4] && ratio !== '9:16',
  };
}

/** 카드 비율대로 높이를 잡되 피드가 너무 길어지지 않게 상한을 둔다. 넘치는 부분은 가운데 기준으로 잘린다. */
export const coverHeightFor = (width: number, aspect: number) =>
  Math.round(Math.min(width / aspect, width * MAX_COVER_HEIGHT_RATIO));
