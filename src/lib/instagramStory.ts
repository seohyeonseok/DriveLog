import Constants from 'expo-constants';
import { Linking, Platform } from 'react-native';
import Share, { Social } from 'react-native-share';

/** Meta 앱 ID가 없으면 인스타그램이 오류 화면을 띄운다. 비어 있으면 스토리를 열지 않고 일반 공유로 넘긴다. */
const APP_ID: string | undefined = Constants.expoConfig?.extra?.metaAppId;

/** 스티커만 보냈을 때 인스타그램이 뒤에 까는 색 */
const BACKDROP = '#17121D';

export type StoryAssets =
  /** 카드 전체, 또는 스티커 뒤에 깔 사진 */
  | { background: string; sticker?: string }
  /** 투명 스티커. 배경은 인스타그램에서 정한다. */
  | { sticker: string; background?: undefined }
  /** 세로 영상. 20초, 50MB까지 */
  | { video: string };

/** 라이브러리는 설치 여부를 알려주지 않는다. iOS는 실패해도 성공으로 끝나고 Android는 Play 스토어를 연다. */
async function canOpenStory(): Promise<boolean> {
  if (Platform.OS === 'ios') return Linking.canOpenURL('instagram-stories://share');
  return (await Share.isPackageInstalled('com.instagram.android')).isInstalled;
}

/** 인스타그램 스토리 편집 화면을 연다. 열 수 없으면 false이고, 호출한 쪽이 일반 공유로 넘긴다. */
export async function openInstagramStory(assets: StoryAssets): Promise<boolean> {
  if (!APP_ID) return false;
  try {
    if (!(await canOpenStory())) return false;
    const { success } = await Share.shareSingle({
      social: Social.InstagramStories,
      appId: APP_ID,
      ...('video' in assets
        ? { backgroundVideo: assets.video }
        : {
            ...(assets.background && { backgroundImage: assets.background }),
            ...(assets.sticker && { stickerImage: assets.sticker }),
          }),
      backgroundTopColor: BACKDROP,
      backgroundBottomColor: BACKDROP,
    });
    return success;
  } catch (e) {
    console.warn(e);
    return false;
  }
}
