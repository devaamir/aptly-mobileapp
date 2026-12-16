import React from 'react';
import {
  Image,
  StyleProp,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
  ViewStyle,
} from 'react-native';
import type { ClinicImage } from '../types/api.types';
import { SIZE } from '../themes/sizes';
import colors from '../themes/colors';

type Props = {
  images: ClinicImage[];
  onPhotoPress: (index: number) => void;
  style?: StyleProp<ViewStyle>;
};

const MAX_TILES = 2;

/**
 * Compact thumbnail pair that sits on the bottom-right of the clinic banner.
 * When there are more photos than tiles, the last tile shows "N+".
 */
export default function ClinicPhotoStrip({ images, onPhotoPress, style }: Props) {
  if (!images.length) return null;

  const visible = images.slice(0, MAX_TILES);
  const hidden = images.length - visible.length;

  return (
    <View style={[styles.container, style]}>
      {visible.map((img, i) => {
        const isOverflowTile = hidden > 0 && i === visible.length - 1;
        const remaining = images.length - i;
        return (
          <TouchableOpacity
            key={img.id}
            style={styles.tile}
            activeOpacity={0.8}
            onPress={() => onPhotoPress(i)}
            accessibilityRole="imagebutton"
            accessibilityLabel={
              isOverflowTile
                ? `View ${remaining} more photos`
                : `Photo ${i + 1} of ${images.length}`
            }
          >
            <Image source={{ uri: img.thumbnailUrl }} style={styles.image} />
            {isOverflowTile && (
              <View style={styles.overlay}>
                <Text allowFontScaling={false} style={styles.overlayText}>
                  {remaining}+
                </Text>
              </View>
            )}
          </TouchableOpacity>
        );
      })}
    </View>
  );
}

const TILE = SIZE(56);

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    gap: SIZE(2),
    padding: SIZE(2),
    borderRadius: SIZE(8),
    backgroundColor: colors.white,
  },
  tile: {
    width: TILE,
    height: TILE,
    borderRadius: SIZE(6),
    overflow: 'hidden',
    backgroundColor: colors.backgroundMuted,
  },
  image: { width: '100%', height: '100%' },
  overlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: colors.overlay,
    alignItems: 'center',
    justifyContent: 'center',
  },
  overlayText: {
    fontFamily: 'Manrope-SemiBold',
    fontSize: SIZE(15),
    color: colors.white,
  },
});
