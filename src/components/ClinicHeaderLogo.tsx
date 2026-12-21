import React, { useState } from 'react';
import { Image, TouchableOpacity, View, StyleSheet } from 'react-native';
import type { ClinicLogo } from '../types/api.types';

type Props = {
  logo: ClinicLogo;
  /** Clinic name, for the accessibility label. */
  name: string;
  /** Height of the logo in the header. */
  height: number;
  /** Wide logos are capped at this width (and shrink in height to keep their shape). */
  maxWidth: number;
  onPress: () => void;
};

/**
 * Clinic logo for the header of a clinic page opened from its QR / link.
 *
 * Uses logo.thumbnailUrl: a 256x256 transparent PNG with the whole logo fitted
 * inside. The empty transparent bands around a wide (or tall) logo are clipped
 * using the logo's own aspect ratio, so the logo itself fills the header height
 * without being cropped or stretched.
 */
export default function ClinicHeaderLogo({ logo, name, height, maxWidth, onPress }: Props) {
  const [failed, setFailed] = useState(false);
  if (failed || !logo.thumbnailUrl) return null;

  const ratio = logo.width > 0 && logo.height > 0 ? logo.width / logo.height : 1;
  let boxH = height;
  let boxW = height * ratio;
  if (boxW > maxWidth) {
    boxW = maxWidth;
    boxH = maxWidth / ratio;
  }
  // The thumbnail is square with the logo's long side touching its edges.
  const side = Math.max(boxW, boxH);

  return (
    <TouchableOpacity
      onPress={onPress}
      activeOpacity={0.7}
      accessibilityRole="button"
      accessibilityLabel={`${name} logo`}
      style={[styles.wrap, { height }]}
    >
      <View style={{ width: boxW, height: boxH, overflow: 'hidden' }}>
        <Image
          source={{ uri: logo.thumbnailUrl }}
          onError={() => setFailed(true)}
          resizeMode="contain"
          style={{
            position: 'absolute',
            width: side,
            height: side,
            left: (boxW - side) / 2,
            top: (boxH - side) / 2,
          }}
        />
      </View>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  wrap: { justifyContent: 'center', alignItems: 'flex-start' },
});
