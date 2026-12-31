/**
 * 공유 카드 사진의 위치·확대 계산. React Native를 import하지 않아 테스트로 직접 실행한다.
 *
 * 변환은 프레임 크기에 대한 비율로 저장한다. 비율·레이아웃이 바뀌어 프레임이 달라져도
 * 같은 구도를 유지하고, 미리보기와 캡처가 같은 값을 쓴다.
 * - scale: cover로 꽉 채운 크기에 대한 배율 (1이면 빈틈없이 딱 맞음)
 * - x, y: 사진 중심이 프레임 중심에서 벗어난 정도. x는 프레임 폭, y는 프레임 높이 기준 비율
 */

export type PhotoSize = { width: number; height: number };
export type PhotoTransform = { scale: number; x: number; y: number };

export const DEFAULT_PHOTO_TRANSFORM: PhotoTransform = { scale: 1, x: 0, y: 0 };
export const MIN_PHOTO_SCALE = 1;
export const MAX_PHOTO_SCALE = 3;

const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));

/** 프레임을 빈틈없이 덮는 가장 작은 사진 크기 (resizeMode cover와 같은 계산) */
export function coverSize(frame: PhotoSize, photo: PhotoSize): PhotoSize {
  if (frame.width <= 0 || frame.height <= 0 || photo.width <= 0 || photo.height <= 0) {
    return { width: Math.max(frame.width, 0), height: Math.max(frame.height, 0) };
  }
  const scale = Math.max(frame.width / photo.width, frame.height / photo.height);
  return { width: photo.width * scale, height: photo.height * scale };
}

/** 배율을 1~3으로, 위치를 빈 가장자리가 보이지 않는 범위 안으로 가둔다 */
export function clampPhotoTransform(
  transform: PhotoTransform,
  frame: PhotoSize,
  photo: PhotoSize
): PhotoTransform {
  const scale = clamp(transform.scale, MIN_PHOTO_SCALE, MAX_PHOTO_SCALE);
  if (frame.width <= 0 || frame.height <= 0) return { scale, x: 0, y: 0 };
  const cover = coverSize(frame, photo);
  const maxX = Math.max(0, (cover.width * scale - frame.width) / 2 / frame.width);
  const maxY = Math.max(0, (cover.height * scale - frame.height) / 2 / frame.height);
  return { scale, x: clamp(transform.x, -maxX, maxX), y: clamp(transform.y, -maxY, maxY) };
}

/** 프레임 안에서 사진을 그릴 위치와 크기 (px) */
export function photoRect(
  transform: PhotoTransform,
  frame: PhotoSize,
  photo: PhotoSize
): { left: number; top: number; width: number; height: number } {
  const t = clampPhotoTransform(transform, frame, photo);
  const cover = coverSize(frame, photo);
  const width = cover.width * t.scale;
  const height = cover.height * t.scale;
  return {
    left: (frame.width - width) / 2 + t.x * frame.width,
    top: (frame.height - height) / 2 + t.y * frame.height,
    width,
    height,
  };
}

/** 드래그한 픽셀만큼 사진을 옮긴다 */
export function panPhoto(
  transform: PhotoTransform,
  dx: number,
  dy: number,
  frame: PhotoSize,
  photo: PhotoSize
): PhotoTransform {
  if (frame.width <= 0 || frame.height <= 0) return clampPhotoTransform(transform, frame, photo);
  return clampPhotoTransform(
    { scale: transform.scale, x: transform.x + dx / frame.width, y: transform.y + dy / frame.height },
    frame,
    photo
  );
}

/**
 * 두 손가락 중심(focal, 프레임 중심 기준 px)을 기준으로 확대한다.
 * focal 아래에 있던 사진의 지점이 확대 뒤에도 같은 자리에 남는다.
 */
export function pinchPhoto(
  transform: PhotoTransform,
  factor: number,
  focal: { x: number; y: number },
  frame: PhotoSize,
  photo: PhotoSize
): PhotoTransform {
  const scale = clamp(transform.scale * factor, MIN_PHOTO_SCALE, MAX_PHOTO_SCALE);
  if (frame.width <= 0 || frame.height <= 0 || transform.scale <= 0) {
    return clampPhotoTransform({ ...transform, scale }, frame, photo);
  }
  const ratio = scale / transform.scale;
  const fx = focal.x / frame.width;
  const fy = focal.y / frame.height;
  return clampPhotoTransform(
    { scale, x: fx - (fx - transform.x) * ratio, y: fy - (fy - transform.y) * ratio },
    frame,
    photo
  );
}

export const isDefaultPhotoTransform = (t: PhotoTransform) =>
  t.scale === DEFAULT_PHOTO_TRANSFORM.scale && t.x === 0 && t.y === 0;
