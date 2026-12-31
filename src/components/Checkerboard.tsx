import { StyleSheet } from 'react-native';
import Svg, { Defs, Pattern, Rect } from 'react-native-svg';

const CELL = 8;

/** 투명한 곳을 나타내는 바둑판무늬. 흰 글자와 검은 글자가 모두 보이는 회색이다. */
export function Checkerboard({ width, height }: { width: number; height: number }) {
  return (
    <Svg width={width} height={height} style={StyleSheet.absoluteFill}>
      <Defs>
        <Pattern id="checker" width={CELL * 2} height={CELL * 2} patternUnits="userSpaceOnUse">
          <Rect width={CELL * 2} height={CELL * 2} fill="#8E8A92" />
          <Rect width={CELL} height={CELL} fill="#77737C" />
          <Rect x={CELL} y={CELL} width={CELL} height={CELL} fill="#77737C" />
        </Pattern>
      </Defs>
      <Rect width={width} height={height} fill="url(#checker)" />
    </Svg>
  );
}
