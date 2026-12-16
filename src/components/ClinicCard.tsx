import React from 'react';
import {
  View,
  Text,
  Image,
  TouchableOpacity,
  StyleSheet,
  ViewStyle,
  Platform,
} from 'react-native';
import colors from '../themes/colors';
import { SIZE } from '../themes/sizes';
import LocationIcon from '../assets/icons/location-icon.svg';
import ArrowRight from '../assets/icons/arrow-right.svg';

type Props = {
  name: string;
  subType: string;
  specialties?: string[];
  location: string;
  distance?: string;
  image?: string;
  /** Clinic never closes (clinic.isOpen24Hours === true) → "24x7 Open" pill on the photo. */
  open24Hours?: boolean;
  onPress?: () => void;
  style?: ViewStyle;
};

export default function ClinicCard({
  name,
  subType,
  specialties,
  location,
  distance = 'NA',
  image,
  open24Hours,
  onPress,
  style,
}: Props) {
  return (
    <TouchableOpacity
      style={[styles.card, style]}
      activeOpacity={0.8}
      onPress={onPress}
    >
      <View>
        <Image
          source={
            image ? { uri: image } : require('../assets/images/aptly-logo2.png')
          }
          style={styles.image}
        />
        {open24Hours ? (
          <View style={styles.open24Pill}>
            <Text allowFontScaling={false} style={styles.open24Text}>24x7 Open</Text>
          </View>
        ) : null}
      </View>
      <View style={styles.info}>
        <View style={styles.topRow}>
          <View style={styles.topRowLeft}>
            <Text allowFontScaling={false} style={styles.name} numberOfLines={1}>
              {name}
            </Text>
            <Text allowFontScaling={false} style={styles.specialtiesText} numberOfLines={1}>
              {subType}
            </Text>
          </View>
        </View>
        <View style={styles.locationRow}>
          <View>
            <LocationIcon
              width={Platform.OS === 'web' ? SIZE(16) : SIZE(12)}
              height={Platform.OS === 'web' ? SIZE(16) : SIZE(12)}
            />
          </View>
          <Text
            allowFontScaling={false}
            style={styles.locationText}
            numberOfLines={1}
          >
            {location}
          </Text>
          <Text allowFontScaling={false} style={styles.distanceText}>
            {distance}
          </Text>
        </View>
      </View>
      <ArrowRight width={SIZE(18)} height={SIZE(18)} />
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SIZE(12),
    padding: SIZE(4),
    marginHorizontal: SIZE(18),
    borderRadius: SIZE(12),
    borderWidth: 1,
    borderColor: colors.cardBorderLight,
    backgroundColor: colors.white,
  },
  image: {
    width: 92,
    height: 92,
    borderRadius: SIZE(10),
    backgroundColor: colors.backgroundLight,
    resizeMode: 'cover',
  },
  open24Pill: {
    position: 'absolute',
    top: SIZE(6),
    left: SIZE(6),
    backgroundColor: colors.white,
    borderRadius: SIZE(20),
    paddingHorizontal: SIZE(6),
    paddingVertical: SIZE(2),
  },
  open24Text: {
    fontFamily: 'Manrope-SemiBold',
    fontSize: SIZE(10),
    color: colors.successText,
  },
  info: {
    flex: 1,
    justifyContent: 'space-between',
    alignSelf: 'stretch',
    paddingVertical: SIZE(7),
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
  },
  topRowLeft: {
    flex: 1,
  },
  name: {
    fontFamily: 'Manrope-SemiBold',
    fontSize: SIZE(16),
    color: colors.textPrimary,
    marginBottom: SIZE(4),
  },
  specialtiesText: {
    fontFamily: 'Manrope-Regular',
    fontSize: SIZE(11),
    color: colors.textSecondary,
    marginBottom: SIZE(4),
  },
  specialtiesDot: {
    fontSize: SIZE(16),
    color: colors.textSecondary,
  },
  locationRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SIZE(4),
    marginTop: SIZE(2),
  },
  locationText: {
    fontFamily: 'Manrope-Regular',
    fontSize: SIZE(11),
    color: colors.textSecondary,
    flex: 1,
  },
  distanceText: {
    fontFamily: 'Manrope-SemiBold',
    fontSize: SIZE(11),
    color: colors.primary,
  },
});
