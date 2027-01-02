import { StyleSheet, Text as NativeText, type TextProps } from 'react-native';

import { currentLanguage } from '@/lib/i18n';
import { scriptOf } from '@/lib/locale';

/** 위아래로 부호가 붙는 문자는 글자 크기의 이 배수만큼 줄 높이가 있어야 잘리지 않는다 */
const TALL_LINE = 1.5;

/** 언어의 글자 모양에 맞춘 Text. 앱 글꼴(한글·라틴·키릴)에 맞춘 줄 높이와 자간을 다른 문자에 맞게 고친다. */
export function Text({ style, ...props }: TextProps) {
  const script = scriptOf(currentLanguage());
  if (script === 'plain') return <NativeText style={style} {...props} />;
  const { fontSize, lineHeight, letterSpacing } = StyleSheet.flatten(style) ?? {};
  const words = typeof props.children !== 'string' || /\p{L}/u.test(props.children);
  return (
    <NativeText
      style={[
        style,
        // 자간을 주면 이어 쓰는 글자가 끊어지거나 부호가 어긋난다
        letterSpacing !== undefined && words && { letterSpacing: 0 },
        script === 'tall' && words && fontSize !== undefined && lineHeight !== undefined && { lineHeight: Math.max(lineHeight, fontSize * TALL_LINE) },
      ]}
      {...props}
    />
  );
}
