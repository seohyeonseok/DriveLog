import { Directory, File, Paths } from 'expo-file-system';

import { coverFileName, parseCoverFileName, type CoverRatio } from './coverImage';

/**
 * 공유 카드로 만든 홈 커버 이미지. DB에는 넣지 않고 문서 폴더의 파일 존재 여부로 판단한다.
 * 파일 이름에 주행 id와 카드 비율이 들어 있어 목록 렌더링에서 동기적으로 찾을 수 있다.
 */

export type DriveCoverImage = { uri: string; aspect: number; titled: boolean };

const coverDir = () => new Directory(Paths.document, 'covers');

/** 커버 폴더의 파일들. 폴더가 없거나 읽지 못하면 빈 배열. */
function coverFiles(): { file: File; driveId: number; aspect: number; createdAt: number; titled: boolean }[] {
  try {
    const dir = coverDir();
    if (!dir.exists) return [];
    return dir
      .list()
      .flatMap((entry) => {
        if (!(entry instanceof File)) return [];
        const parsed = parseCoverFileName(entry.name);
        return parsed && entry.exists && entry.size > 0 ? [{ file: entry, ...parsed }] : [];
      })
      .sort((a, b) => b.createdAt - a.createdAt);
  } catch (e) {
    console.warn(e);
    return [];
  }
}

/** 홈 목록용. 주행 id마다 가장 최근 커버 하나만 돌려준다. */
export function listDriveCovers(): Record<number, DriveCoverImage> {
  const covers: Record<number, DriveCoverImage> = {};
  for (const { file, driveId, aspect, titled } of coverFiles()) {
    covers[driveId] ??= { uri: file.uri, aspect, titled };
  }
  return covers;
}

export const getDriveCover = (driveId: number): DriveCoverImage | null =>
  listDriveCovers()[driveId] ?? null;

/**
 * 캡처한 카드를 이 주행의 홈 커버로 저장한다. 이전 커버 파일은 지운다.
 * 실패하면 던지므로 호출 쪽에서 공유·저장을 막지 않게 감싸야 한다.
 */
export async function saveDriveCover(
  driveId: number,
  ratio: CoverRatio,
  sourceUri: string,
  showTitle: boolean
): Promise<string> {
  const dir = coverDir();
  if (!dir.exists) dir.create({ intermediates: true });
  const target = new File(dir, coverFileName(driveId, ratio, Date.now(), showTitle));
  await new File(sourceUri).copy(target);
  // 새 커버가 자리 잡은 뒤에야 옛 파일을 지운다
  for (const { file, driveId: id } of coverFiles()) {
    if (id === driveId && file.uri !== target.uri) {
      try {
        file.delete();
      } catch (e) {
        console.warn(e);
      }
    }
  }
  return target.uri;
}

/** 기본 커버로 되돌리기. 지울 게 없거나 실패하면 false. */
export function deleteDriveCover(driveId: number): boolean {
  let deleted = false;
  for (const { file, driveId: id } of coverFiles()) {
    if (id !== driveId) continue;
    try {
      file.delete();
      deleted = true;
    } catch (e) {
      console.warn(e);
    }
  }
  return deleted;
}
