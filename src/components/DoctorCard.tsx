import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet, Image, ViewStyle, StyleProp, Platform } from 'react-native';
import colors from '../themes/colors';
import { SIZE } from '../themes/sizes';
import LocationIcon from '../assets/icons/location-icon.svg';
import ArrowRight from '../assets/icons/arrow-right.svg';
import type { Schedule, TodayEndedSession } from '../types/api.types';
import { formatSessionLabel, resolveSessionStatus } from '../utils/schedule';

type Props = {
  name: string;
  type: string;
  hospital?: string;
  clinicType?: string;
  experience: string;
  image?: string;
  location?: string;
  distance?: string;
  nextSchedule?: Schedule;
  /** Set when a session already ended today (clinic pressed Stop). */
  todayEndedSession?: TodayEndedSession | null;
  isOnLeave?: boolean;
  onPress?: () => void;
  onBookPress?: () => void;
  style?: StyleProp<ViewStyle>;
};

type BadgeStatus = 'live' | 'not_started' | 'booking_open';

function getScheduleInfo(schedule?: Schedule): { label: string; status: BadgeStatus } {
  if (!schedule) return { label: 'No upcoming sessions', status: 'booking_open' };
  const sessionStatus = resolveSessionStatus(schedule);
  const status: BadgeStatus =
    sessionStatus === 'live' ? 'live' : sessionStatus === 'not_started' ? 'not_started' : 'booking_open';
  return { label: formatSessionLabel(schedule), status };
}

const statusConfig = {
  live: { bg: colors.successLight, text: colors.successText, dot: colors.successDot, label: 'Live' },
  not_started: { bg: colors.warningLight, text: colors.warningText, dot: colors.warningDot, label: 'Not started yet' },
  booking_open: { bg: '#EFF6FF', text: '#2563EB', dot: '#2563EB', label: 'Booking Open' },
  ended: { bg: colors.backgroundGrey, text: colors.textSecondary, dot: colors.textMuted, label: 'Ended today' },
  leave: { bg: colors.cancelledBg, text: colors.cancelledDot, dot: colors.cancelledDot, label: 'Leave Today' },
};

const DoctorCard = ({ name, type, hospital, clinicType, experience, image, location, distance, nextSchedule, todayEndedSession, isOnLeave, onPress, onBookPress, style }: Props) => {
  const { label, status } = getScheduleInfo(nextSchedule);
  const endedToday = !!todayEndedSession;
  // Leave replaces the status. Ended today → grey badge, unless the next session (later today) is already live.
  const s = isOnLeave
    ? statusConfig.leave
    : endedToday && status !== 'live'
      ? statusConfig.ended
      : statusConfig[status];
  // No session at all → "No upcoming sessions" and no badge (unless on leave / ended today)
  const showBadge = !!nextSchedule || !!isOnLeave || endedToday;
  const footerLabel = endedToday && !isOnLeave
    ? (nextSchedule ? `Next: ${label}` : 'Consultation ended for today')
    : label;
  // Guests can open the booking page; login is asked for on Confirm
  const handleBookPress = () => onBookPress?.();

  return (
    <>
      <TouchableOpacity style={[styles.card, style]} activeOpacity={0.8} onPress={onPress}>
        <View style={styles.topCard}>
          <View style={styles.cardTop}>
            <View style={styles.avatar}>
              {image ? <Image source={{ uri: image }} style={styles.avatarImg} /> : <Image source={require('../assets/images/doctor-profile.png')} style={styles.avatarImg} />}
            </View>
            <View style={styles.cardTopInfo}>
              <Text allowFontScaling={false} style={styles.primaryText}>{name}</Text>
              <Text allowFontScaling={false} style={styles.secondaryText} numberOfLines={1} ellipsizeMode="tail">{type}</Text>
            </View>
            <ArrowRight width={SIZE(18)} height={SIZE(18)} />
          </View>
          <View style={styles.cardBottom}>
            {hospital ? <Text allowFontScaling={false} style={styles.hospitalText}>{hospital}</Text> : null}
            {clinicType ? <Text allowFontScaling={false} style={styles.clinicTypeText}>{clinicType}</Text> : null}
            {location ? (
              <View style={styles.locationRow}>
                <View style={[styles.locationRow, { width: '80%' }]}>
                  <LocationIcon width={SIZE(11)} height={SIZE(11)} />
                  <Text allowFontScaling={false} style={styles.locationText} numberOfLines={1}>{location}</Text>
                </View>
                <Text style={styles.distanceText}>{distance ? ` ${distance}` : ''}</Text>
              </View>
            ) : null}
          </View>
          {Platform.OS === 'android' ? (
            <View style={styles.divider} />
          ) : (
            <View style={styles.iosDivider}>
              {Array.from({ length: 40 }).map((_, i) => (
                <View key={i} style={styles.iosDash} />
              ))}
            </View>
          )}
          <View style={styles.cardCenter}>
            <View>
              <Text allowFontScaling={false} style={styles.expYears}>{experience.replace(' exp', '')}</Text>
              <Text allowFontScaling={false} style={styles.expLabel}>Experience</Text>
            </View>
            <TouchableOpacity style={styles.bookBtn} activeOpacity={0.8} onPress={handleBookPress}>
              <Text allowFontScaling={false} style={styles.bookBtnText}>Book Appointment</Text>
            </TouchableOpacity>
          </View>
        </View>
        <View style={styles.cardFooter}>
          <Text allowFontScaling={false} style={styles.bookingTime} numberOfLines={1} ellipsizeMode="tail">{footerLabel}</Text>
          {showBadge ? (
            <View style={[styles.statusBadge, { backgroundColor: s.bg }]}>
              <View style={[styles.statusDot, { backgroundColor: s.dot }]} />
              <Text allowFontScaling={false} style={[styles.statusText, { color: s.text }]}>{s.label}</Text>
            </View>
          ) : null}
        </View>
      </TouchableOpacity>
    </>
  );
};

const styles = StyleSheet.create({
  card: {
    marginHorizontal: 0,
    borderRadius: SIZE(12),
    backgroundColor: colors.cardBorder,
  },
  topCard: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: SIZE(12),
    padding: SIZE(14),
    backgroundColor: colors.white,
  },
  cardTop: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SIZE(12),
  },
  avatar: {
    width: SIZE(56),
    height: SIZE(56),
    borderRadius: SIZE(28),
    backgroundColor: colors.backgroundLight,
    overflow: 'hidden',
  },
  avatarImg: {
    width: '100%',
    height: '100%',
  },
  cardTopInfo: { flex: 1 },
  primaryText: {
    fontFamily: 'Manrope-SemiBold',
    fontSize: SIZE(15),
    color: colors.textPrimary,
  },
  secondaryText: {
    fontFamily: 'Manrope-Regular',
    fontSize: SIZE(12),
    color: colors.textSecondary,
    marginTop: SIZE(2),
  },
  hospitalText: {
    fontFamily: 'Manrope-Medium',
    fontSize: SIZE(13),
    color: colors.textSubdued,
  },
  clinicTypeText: {
    fontFamily: 'Manrope-Regular',
    fontSize: SIZE(11),
    color: colors.textSecondary,
    marginTop: SIZE(2),
  },
  locationRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SIZE(3),
    marginTop: SIZE(4),
  },
  locationText: {
    fontFamily: 'Manrope-Regular',
    fontSize: SIZE(12),
    color: colors.textSubdued,
    flex: 1,
  },
  cardBottom: {
    marginTop: SIZE(12),
  },
  dividerWrapper: {
    marginTop: SIZE(12),
    overflow: 'hidden',
  },
  divider: {
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    borderStyle: 'dashed',
    marginTop: SIZE(12),
  },
  iosDivider: {
    flexDirection: 'row',
    marginTop: SIZE(12),
    overflow: 'hidden',
    gap: SIZE(4),
  },
  iosDash: {
    width: SIZE(6),
    height: 1,
    backgroundColor: colors.border,
  },
  cardCenter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flexWrap: 'wrap',
    rowGap: SIZE(10),
    marginTop: SIZE(12),
  },
  expYears: {
    fontFamily: 'Manrope-Medium',
    fontSize: SIZE(13),
    color: colors.textSubdued,
  },
  expLabel: {
    fontFamily: 'Manrope-Regular',
    fontSize: SIZE(11),
    color: colors.textSecondary,
    marginTop: SIZE(2),
  },
  bookBtn: {
    maxWidth: '100%',
    backgroundColor: colors.primary,
    paddingHorizontal: SIZE(20),
    paddingVertical: SIZE(16),
    borderRadius: SIZE(12),
  },
  bookBtnText: {
    fontFamily: 'Manrope-SemiBold',
    fontSize: SIZE(13),
    color: colors.white,
  },
  cardFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.cardBorder,
    paddingVertical: SIZE(8),
    paddingHorizontal: SIZE(14),
    borderBottomLeftRadius: SIZE(12),
    borderBottomRightRadius: SIZE(12),
  },
  bookingTime: {
    fontFamily: 'Manrope-Regular',
    fontSize: SIZE(11),
    color: colors.textPrimary,
    flex: 1,
    marginRight: SIZE(8),
  },
  statusBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SIZE(4),
    backgroundColor: colors.successLight,
    paddingHorizontal: SIZE(8),
    paddingVertical: SIZE(4),
    borderRadius: SIZE(20),
    flexShrink: 0,
  },
  statusDot: {
    width: SIZE(6),
    height: SIZE(6),
    borderRadius: SIZE(3),
    backgroundColor: colors.successDot,
  },
  statusText: {
    fontFamily: 'Manrope-SemiBold',
    fontSize: SIZE(12),
    color: colors.successText,
  },
  distanceText: {
    fontFamily: 'Manrope-SemiBold',
    fontSize: SIZE(13),
    color: colors.primary
  }
});

export default DoctorCard;
