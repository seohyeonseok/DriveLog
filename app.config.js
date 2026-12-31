// app.json 위에, 환경 변수나 파일 목록에 따라 달라지는 값만 더한다.
const fs = require('fs');

const NATIVE_LOCALES = './src/locales/native';

module.exports = ({ config, projectRoot }) => {
  const googleMapsKey = process.env.GOOGLE_MAPS_ANDROID_API_KEY || undefined;
  // 인스타 스토리 공유에 필요한 Meta App ID. 없으면 앱이 일반 공유로 넘긴다.
  const metaAppId = process.env.META_APP_ID || undefined;
  const locales = fs
    .readdirSync(`${projectRoot}/${NATIVE_LOCALES}`)
    .map((file) => file.replace(/\.json$/, ''))
    .sort();

  return {
    ...config,
    locales: Object.fromEntries(locales.map((l) => [l, `${NATIVE_LOCALES}/${l}.json`])),
    plugins: [
      ...config.plugins,
      ['expo-localization', { supportedLocales: locales }],
      ['react-native-maps', { androidGoogleMapsApiKey: googleMapsKey }],
    ],
    // 키 자체는 넣지 않는다. 키 없이 Android 지도를 띄우면 앱이 종료되므로 화면에서 확인한다.
    extra: { ...config.extra, hasGoogleMapsKey: googleMapsKey !== undefined, metaAppId },
  };
};
