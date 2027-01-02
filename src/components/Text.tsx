import { StyleSheet, Text as NativeText, type TextProps } from 'react-native';

import { currentLanguage } from '@/lib/i18n';
import { minLineHeight, scriptOf } from '@/lib/locale';

/** 언어의 글자 모양에 맞춘 Text. 앱 글꼴(한글·라틴·키릴)에 맞춘 줄 높이와 자간을 다른 문자에 맞게 고친다. */
export function Text({ style, ...props }: TextProps) {
  const language = currentLanguage();
  if (scriptOf(language) === 'plain') return <NativeText style={style} {...props} />;
  const { fontSize, lineHeight, letterSpacing } = StyleSheet.flatten(style) ?? {};
  const minLine = minLineHeight(language);
  const words = typeof props.children !== 'string' || /\p{L}/u.test(props.children);
  return (
    <NativeText
      style={[
        style,
        // 자간을 주면 이어 쓰는 글자가 끊어지거나 부호가 어긋난다
        letterSpacing !== undefined && words && { letterSpacing: 0 },
        minLine > 0 && words && fontSize !== undefined && lineHeight !== undefined && { lineHeight: Math.max(lineHeight, fontSize * minLine) },
      ]}
      {...props}
    />
  );
}
