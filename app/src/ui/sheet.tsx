import React, { ReactNode, useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, PanResponder, Platform, Pressable, ScrollView, View } from 'react-native';
import { ui, useColors } from './index';

export type Detent = 'small' | 'medium' | 'large';
const NEXT: Record<Detent, Detent> = { small: 'medium', medium: 'large', large: 'medium' };

/** Resizable bottom sheet over the map: drag the grabber, or tap it. */
export function Sheet({ available, detent, onDetent, header, children }: {
  available: number; detent: Detent; onDetent: (d: Detent) => void; header: ReactNode; children: ReactNode;
}) {
  const c = useColors();
  const heights: Record<Detent, number> = { small: Math.min(116, available), medium: Math.round(available * 0.52), large: Math.max(200, available - 56) };
  const height = useRef(new Animated.Value(heights[detent])).current;
  const [still, setStill] = useState(false);
  useEffect(() => void AccessibilityInfo.isReduceMotionEnabled().then(setStill), []);
  const live = useRef({ heights, detent, onDetent, still });
  live.current = { heights, detent, onDetent, still };

  const settle = (d: Detent) => {
    const toValue = live.current.heights[d];
    if (live.current.still) height.setValue(toValue);
    else Animated.spring(height, { toValue, damping: 32, stiffness: 300, mass: 1, useNativeDriver: false }).start();
  };
  useEffect(() => settle(detent), [detent, available]);

  const pan = useRef(PanResponder.create({
    onMoveShouldSetPanResponder: (_e, g) => Math.abs(g.dy) > 6 && Math.abs(g.dy) > Math.abs(g.dx),
    onPanResponderMove: (_e, g) => {
      const { heights: h, detent: d } = live.current;
      height.setValue(Math.min(h.large, Math.max(h.small, h[d] - g.dy)));
    },
    onPanResponderTerminate: () => settle(live.current.detent),
    onPanResponderRelease: (_e, g) => {
      const { heights: h, detent: d, onDetent: set } = live.current;
      const aim = h[d] - g.dy - g.vy * 180;
      const to = (Object.keys(h) as Detent[]).reduce((best, k) => (Math.abs(h[k] - aim) < Math.abs(h[best] - aim) ? k : best), 'small' as Detent);
      if (to === d) settle(d);
      else set(to);
    },
  })).current;

  return (
    <Animated.View style={[ui.shadow, { position: 'absolute', left: 0, right: 0, bottom: 0, height, backgroundColor: c.bg, borderTopLeftRadius: 24, borderTopRightRadius: 24, overflow: 'hidden' }]}>
      <View {...pan.panHandlers} style={Platform.OS === 'web' ? ({ touchAction: 'none', cursor: 'grab' } as object) : undefined}>
        <Pressable accessibilityRole="button" accessibilityLabel={detent === 'large' ? 'Réduire le panneau' : 'Agrandir le panneau'} onPress={() => onDetent(NEXT[detent])} style={{ height: 22, alignItems: 'center', justifyContent: 'center' }}>
          <View style={{ width: 36, height: 5, borderRadius: 3, backgroundColor: c.control }} />
        </Pressable>
        {header}
      </View>
      <ScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: 16, paddingTop: 8, gap: 20 }}>{children}</ScrollView>
    </Animated.View>
  );
}
