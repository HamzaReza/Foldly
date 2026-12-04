import { Canvas } from '@shopify/react-native-skia';
import { memo, useMemo } from 'react';
import { StyleSheet } from 'react-native';
import { GestureDetector, useTapGesture } from 'react-native-gesture-handler';
import { scheduleOnRN } from 'react-native-worklets';

import { Background } from './Background';
import { BOARD_MODE_FOLD, type BoardValues } from './boardValues';
import { Confetti } from './Confetti';
import { CreaseOverlay } from './CreaseOverlay';
import type { HoleShapeId } from './holeShapes';
import { creaseHit, encodeCrease, type PlayLayout } from './layout';
import { Minimap } from './Minimap';
import { Paper } from './Paper';
import { PunchTool } from './PunchTool';
import { restingGeometry } from './scene';
import type { PaperSkin } from './skins';

interface BoardProps {
  values: BoardValues;
  layout: PlayLayout;
  skin: PaperSkin;
  shape: HoleShapeId;
  target: number[];
  high: boolean;
  reducedMotion: boolean;
  /** A crease was selected on the UI thread (already highlighted). */
  onCreaseSelected: (code: number) => void;
  /** Any other tap on the canvas (punch mode, or a tap while an animation runs). */
  onTap: (x: number, y: number) => void;
}

/**
 * The one full-screen Skia canvas (spec §9): desk, minimap, confetti (behind the paper, so it pops
 * out from under the sheet), paper, crease highlight and punch tool. HUD and overlays are React Native views above it. In Fold mode a tap selects the
 * nearest crease right on the UI thread, so the highlight shows on the next frame.
 */
function BoardComponent({
  values,
  layout,
  skin,
  shape,
  target,
  high,
  reducedMotion,
  onCreaseSelected,
  onTap,
}: BoardProps) {
  const { scene, mode, busy, selected } = values;

  const tapConfig = useMemo(
    () => ({
      onActivate: (event: { x: number; y: number }) => {
        'worklet';
        if (busy.get() || mode.get() !== BOARD_MODE_FOLD) {
          scheduleOnRN(onTap, event.x, event.y);
          return;
        }
        const geo = restingGeometry(scene.get());
        const crease = creaseHit(layout, geo.w, geo.h, event.x, event.y);
        if (crease === null) return;
        const code = encodeCrease(crease);
        selected.set(code);
        scheduleOnRN(onCreaseSelected, code);
      },
    }),
    [busy, mode, scene, layout, selected, onTap, onCreaseSelected],
  );
  const tap = useTapGesture(tapConfig);

  return (
    <GestureDetector gesture={tap}>
      <Canvas style={StyleSheet.absoluteFill}>
        <Background width={layout.width} height={layout.height} skin={skin} />
        <Minimap values={values} layout={layout} target={target} skin={skin} shape={shape} />
        <Confetti values={values} />
        <Paper
          values={values}
          skin={skin}
          shape={shape}
          high={high}
          reducedMotion={reducedMotion}
        />
        <CreaseOverlay values={values} layout={layout} skin={skin} />
        <PunchTool values={values} skin={skin} />
      </Canvas>
    </GestureDetector>
  );
}

export const Board = memo(BoardComponent);
