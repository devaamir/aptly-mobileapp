import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import type { ClinicImage } from '../types/api.types';
import colors from '../themes/colors';
import { SIZE } from '../themes/sizes';

type Props = {
  images: ClinicImage[];
  /** Index to open at; null = closed. */
  index: number | null;
  onClose: () => void;
};

/**
 * Full-screen clinic photo viewer (web). One photo at a time with prev / next
 * arrows, ← / → / Esc keys, and a counter. Shows the thumbnail until the full
 * image loads. Clicking the dark area around the photo closes it.
 */
export default function PhotoViewer({ images, index, onClose }: Props) {
  const [current, setCurrent] = useState(index ?? 0);
  const [loaded, setLoaded] = useState(false);
  const open = index !== null && images.length > 0;
  const count = images.length;

  useEffect(() => {
    if (index !== null) setCurrent(index);
  }, [index]);

  useEffect(() => {
    setLoaded(false);
  }, [current]);

  const go = (step: number) => setCurrent(c => (c + step + count) % count);

  useEffect(() => {
    if (!open || Platform.OS !== 'web') return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      else if (e.key === 'ArrowRight') go(1);
      else if (e.key === 'ArrowLeft') go(-1);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, count]);

  if (!open) return null;
  const img = images[Math.min(current, count - 1)];

  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose}>
      <Pressable style={styles.root} onPress={onClose} accessibilityLabel="Close photo viewer">
        <View style={styles.stage} pointerEvents="box-none">
          <Pressable style={styles.photoWrap} onPress={e => e.stopPropagation()}>
            {!loaded && (
              <Image source={{ uri: img.thumbnailUrl }} style={styles.photo} resizeMode="contain" />
            )}
            <Image
              key={img.id}
              source={{ uri: img.url }}
              style={[styles.photo, !loaded && styles.hidden]}
              resizeMode="contain"
              onLoad={() => setLoaded(true)}
              accessibilityLabel={`Clinic photo ${current + 1} of ${count}`}
            />
          </Pressable>
          {!loaded && <ActivityIndicator style={styles.spinner} color={colors.white} />}
        </View>

        <View style={styles.topBar} pointerEvents="box-none">
          <Text allowFontScaling={false} style={styles.counter}>
            {current + 1}/{count}
          </Text>
          <TouchableOpacity onPress={onClose} style={styles.roundBtn} accessibilityRole="button" accessibilityLabel="Close photo viewer">
            <Text allowFontScaling={false} style={styles.btnText}>✕</Text>
          </TouchableOpacity>
        </View>

        {count > 1 && (
          <>
            <TouchableOpacity
              style={[styles.roundBtn, styles.navBtn, styles.navLeft]}
              onPress={e => { e.stopPropagation(); go(-1); }}
              accessibilityRole="button"
              accessibilityLabel="Previous photo"
            >
              <Text allowFontScaling={false} style={styles.btnText}>‹</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.roundBtn, styles.navBtn, styles.navRight]}
              onPress={e => { e.stopPropagation(); go(1); }}
              accessibilityRole="button"
              accessibilityLabel="Next photo"
            >
              <Text allowFontScaling={false} style={styles.btnText}>›</Text>
            </TouchableOpacity>
          </>
        )}
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.black },
  stage: { ...StyleSheet.absoluteFillObject, alignItems: 'center', justifyContent: 'center', padding: SIZE(56) },
  photoWrap: { width: '100%', height: '100%' },
  photo: { ...StyleSheet.absoluteFillObject },
  hidden: { opacity: 0 },
  spinner: { position: 'absolute' },
  topBar: {
    position: 'absolute',
    top: SIZE(12),
    left: SIZE(16),
    right: SIZE(16),
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  counter: { fontFamily: 'Manrope-Medium', fontSize: SIZE(14), color: colors.white },
  roundBtn: {
    width: SIZE(36),
    height: SIZE(36),
    borderRadius: SIZE(18),
    backgroundColor: colors.white20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  btnText: { fontSize: SIZE(18), color: colors.white, lineHeight: SIZE(20) },
  navBtn: { position: 'absolute', top: '50%', marginTop: -SIZE(18) },
  navLeft: { left: SIZE(12) },
  navRight: { right: SIZE(12) },
});
