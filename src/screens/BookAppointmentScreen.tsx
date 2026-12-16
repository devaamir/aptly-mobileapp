import React, { useState, useEffect, useRef } from 'react';
import { goBackOrHome } from '../utils/goBack';
import { isPastSessionStart } from '../utils/schedule';
import { View, Text, TouchableOpacity, StyleSheet, StatusBar, ScrollView, Platform, Image, Alert, KeyboardAvoidingView, Modal, useWindowDimensions, ActivityIndicator } from 'react-native';
import DateTimePicker from 'react-native-ui-datepicker';
import dayjs from 'dayjs';
import { SafeAreaView } from 'react-native-safe-area-context';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { NativeStackScreenProps } from '@react-navigation/native-stack';
import { RootStackParamList } from '../navigations/Navigation';
import colors from '../themes/colors';
import { SIZE } from '../themes/sizes';
import { headerSidePadding } from '../utils/layout';
import BackArrow from '../assets/icons/back-arrows.svg';

const formatAge = (dob: string): string => {
  const birth = new Date(dob);
  const now = new Date();
  const totalMonths = (now.getFullYear() - birth.getFullYear()) * 12 + (now.getMonth() - birth.getMonth());
  if (totalMonths < 12) return `${Math.max(totalMonths, 0)} months`;
  return `${Math.floor(totalMonths / 12)} years`;
};
import DownArrowGrey from '../assets/icons/down-arrow-grey.svg';
import CalendarIcon from '../assets/icons/calendar-icon.svg';
import ArrowRight from '../assets/icons/arrow-right.svg';
import SwipeToBook from '../components/SwipeToBook';
import PatientSelector from '../components/PatientSelector';
import BottomModal from '../components/BottomModal';
import AppInput from '../components/AppInput';
import AppDropdown from '../components/AppDropdown';
import PrimaryButton from '../components/PrimaryButton';
import { createAppointment, getPatients, addPatient, getDoctorSchedule, getDoctor, Patient, Doctor } from '../services/api';
import { useAuth } from '../context/AuthContext';
import LoginModal from '../components/LoginModal';
import ShareButton from '../components/ShareButton';
import FocusedHelmet from '../components/FocusedHelmet';
import { bookingShortUrl } from '../utils/shortId';
import { Schedule } from '../services/api';


type Props = NativeStackScreenProps<RootStackParamList, 'BookAppointment'>;

const WEEK_DAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
const to12h = (time: string) => {
  const [h, m] = time.split(':').map(Number);
  return `${h % 12 || 12}:${String(m).padStart(2, '0')} ${h >= 12 ? 'PM' : 'AM'}`;
};

/**
 * Uses the doctor passed from the previous screen. When the page is opened from its URL
 * (refresh, shared link) only `doctorId` is there, so the doctor is loaded first.
 */
export default function BookAppointmentScreen({ navigation, route }: Props) {
  const { doctor: passedDoctor, doctorId: paramDoctorId } = route.params ?? {};
  const hasDoctor = !!passedDoctor && typeof passedDoctor === 'object';
  const doctorId = paramDoctorId ?? (hasDoctor ? passedDoctor.id : undefined);
  const [doctor, setDoctor] = useState<Doctor | null>(hasDoctor ? passedDoctor : null);
  const [failed, setFailed] = useState(false);

  // Keep the doctor id in the URL so the page survives a refresh
  useEffect(() => {
    if (doctorId && !paramDoctorId) navigation.setParams({ doctorId });
  }, [doctorId, paramDoctorId, navigation]);

  useEffect(() => {
    if (doctor) return;
    if (!doctorId) { setFailed(true); return; }
    getDoctor(doctorId)
      .then(res => setDoctor(res.data))
      .catch(() => setFailed(true));
  }, [doctor, doctorId]);

  if (!doctor) {
    return (
      <View style={styles.loaderScreen}>
        {failed ? (
          <>
            <Text allowFontScaling={false} style={styles.loaderText}>Couldn't load this booking page.</Text>
            <TouchableOpacity onPress={() => goBackOrHome(navigation)}>
              <Text allowFontScaling={false} style={styles.loaderLink}>Go back</Text>
            </TouchableOpacity>
          </>
        ) : (
          <ActivityIndicator color={colors.primary} />
        )}
      </View>
    );
  }
  return <BookAppointmentContent navigation={navigation} route={route} doctor={doctor} />;
}

function BookAppointmentContent({ navigation, route, doctor }: Props & { doctor: Doctor }) {
  const { clinicId } = route.params ?? {};
  const { width: screenWidth } = useWindowDimensions();
  const isDesktop = screenWidth >= 768;
  const relevantCenters = clinicId
    ? doctor.medicalCenters.filter(mc => mc.id === clinicId)
    : doctor.medicalCenters;
  const DAYS = Array.from({ length: doctor.advanceBookingLimit || 30 }, (_, i) => {
    const d = new Date();
    d.setDate(d.getDate() + i);
    return {
      weekday: d.toLocaleDateString('en-US', { weekday: 'short' }),
      dateMonth: `${d.getDate()} ${d.toLocaleDateString('en-US', { month: 'short' })}`,
      full: d,
    };
  });
  // Weekdays the doctor has a session at this clinic (from the weekly schedule).
  // The real sessions for a date are still loaded when it is selected.
  const availableWeekdays = new Set(
    relevantCenters.flatMap(mc => mc.schedules ?? []).map(sc => sc.dayOfWeek?.toLowerCase()),
  );
  const hasWeeklySchedule = availableWeekdays.size > 0;
  const isDayAvailable = (d: Date) => !hasWeeklySchedule || availableWeekdays.has(WEEK_DAYS[d.getDay()]);
  const { user } = useAuth();
  // Start on the first date the doctor is available
  const [selectedDay, setSelectedDay] = useState(() => Math.max(0, DAYS.findIndex(d => isDayAvailable(d.full))));
  const [selectedPatient, setSelectedPatient] = useState<string | null>(null);
  const [selectedSession, setSelectedSession] = useState<string | null>(() => {
    const todayName = WEEK_DAYS[new Date().getDay()];
    const first = relevantCenters.flatMap(mc => mc.schedules ?? []).find(s => s.dayOfWeek === todayName);
    return first?.id ?? null;
  });
  const [showCalendar, setShowCalendar] = useState(false);
  const [loading, setLoading] = useState(false);
  // Per date: sessions + whether the doctor is on leave that day (GET /doctors/:id/schedule)
  const [scheduleCache, setScheduleCache] = useState<Record<string, { sessions: Schedule[]; isOnLeave: boolean }>>({});
  const [scheduleFetching, setScheduleFetching] = useState(false);
  const [patients, setPatients] = useState<Patient[]>([]);
  const [showAddMember, setShowAddMember] = useState(false);
  const [memberName, setMemberName] = useState('');
  const [memberPhone, setMemberPhone] = useState('');
  const [memberGender, setMemberGender] = useState('');
  const [memberAge, setMemberAge] = useState('');
  const [addingMember, setAddingMember] = useState(false);
  // Guests can fill in the booking; login is asked for on Confirm (or Add Member)
  const [showLoginModal, setShowLoginModal] = useState(false);

  // Date row: with a mouse there is no swipe, so arrows page through the dates
  const daysScrollRef = useRef<ScrollView>(null);
  const [daysScroll, setDaysScroll] = useState({ x: 0, view: 0, content: 0 });
  const canScrollDaysBack = daysScroll.x > 4;
  const canScrollDaysForward = daysScroll.x + daysScroll.view < daysScroll.content - 4;
  const scrollDays = (dir: 1 | -1) => {
    const step = Math.max(daysScroll.view - SIZE(80), SIZE(80));
    daysScrollRef.current?.scrollTo({ x: Math.max(0, daysScroll.x + dir * step), animated: true });
  };

  const handleAddMember = async () => {
    if (!memberName || !memberPhone || !memberGender || !(parseInt(memberAge) > 0 && parseInt(memberAge) < 120)) return;
    try {
      setAddingMember(true);
      const dateOfBirth = `${new Date().getFullYear() - parseInt(memberAge)}-01-01`;
      await addPatient(memberName, memberPhone, memberGender.toLowerCase(), dateOfBirth);
      const res = await getPatients();
      const valid = res.data.filter(p => !!p.name);
      setPatients(valid);
      setShowAddMember(false);
      setMemberName(''); setMemberPhone(''); setMemberGender(''); setMemberAge('');
    } catch (err: any) {
      Alert.alert('Error', err?.message || 'Failed to add member');
    } finally {
      setAddingMember(false);
    }
  };

  // Patients belong to the logged-in account; load them once the user is logged in
  useEffect(() => {
    if (!user) return;
    getPatients().then(res => {
      const valid = res.data.filter(p => !!p.name);
      setPatients(valid);
      if (valid.length > 0) setSelectedPatient(prev => prev ?? valid[0].id);
    }).catch(() => {});
  }, [user]);

  const handleGetToken = async () => {
    if (!user) { setShowLoginModal(true); return; }
    if (!selectedPatient || !selectedSession) return;
    try {
      setLoading(true);
      const res = await createAppointment(selectedDateStr, selectedSession, selectedPatient);
      navigation.navigate('BookingConfirmed', {
        token: res.data.tokenNumber,
        doctorName: doctor.name,
        hospital: relevantCenters[0]?.name ?? '',
        date: DAYS[selectedDay].dateMonth,
      });
    } catch (err: any) {
      Alert.alert('Error', err?.message || 'Failed to book appointment');
    } finally {
      setLoading(false);
    }
  };


  const selectedDate = DAYS[selectedDay].full;
  const selectedDateStr = `${selectedDate.getFullYear()}-${String(selectedDate.getMonth() + 1).padStart(2, '0')}-${String(selectedDate.getDate()).padStart(2, '0')}`;
  const todaySessions = scheduleCache[selectedDateStr]?.sessions ?? [];
  const isOnLeave = scheduleCache[selectedDateStr]?.isOnLeave === true;
  const isToday = selectedDay === 0;
  const nowMins = new Date().getHours() * 60 + new Date().getMinutes();
  /** Not bookable: clinic pressed Stop today (sessionStatus 'ended'), or today's stop time has passed. */
  const isSessionExpired = (s: { stopTime: string; sessionStatus?: Schedule['sessionStatus'] }) => {
    if (!isToday) return false;
    if (s.sessionStatus === 'ended') return true;
    const [eh, em] = s.stopTime.split(':').map(Number);
    return nowMins > eh * 60 + em;
  };
  const sessionNote = (s: Schedule, available = 'remaining') =>
    isSessionExpired(s)
      ? (s.sessionStatus === 'ended' ? 'Session ended' : 'Session Expired')
      : `${s.remainingTokenCount ?? s.tokenLimit} tokens ${available}`;
  // Header badge for the selected date. Backend sessionStatus when present; else isLive / clock.
  const hasBackendStatus = todaySessions.some(s => !!s.sessionStatus);
  const headerStatus: 'live' | 'not_started' | 'booking_open' | 'ended' = (() => {
    if (hasBackendStatus) {
      if (todaySessions.some(s => s.sessionStatus === 'live')) return 'live';
      // 'not_started' from the backend also covers sessions whose start time is still ahead
      if (todaySessions.some(s => s.sessionStatus === 'not_started' && isPastSessionStart({ ...s, nextDate: selectedDateStr }))) return 'not_started';
      if (isToday && todaySessions.length > 0 && todaySessions.every(s => s.sessionStatus === 'ended')) return 'ended';
      return 'booking_open';
    }
    if (isToday && todaySessions.some(s => s.isLive === true)) return 'live';
    const inWindow = isToday && todaySessions.some(s => {
      const [sh, sm] = s.startTime.split(':').map(Number);
      const [eh, em] = s.stopTime.split(':').map(Number);
      return nowMins >= sh * 60 + sm && nowMins <= eh * 60 + em;
    });
    return inWindow ? 'not_started' : 'booking_open';
  })();
  const headerBadge = {
    live: { bg: colors.successLight, text: colors.successText, dot: colors.successDot, label: 'Live' },
    not_started: { bg: colors.warningLight, text: colors.warningText, dot: colors.warningDot, label: 'Not Started' },
    booking_open: { bg: '#EFF6FF', text: '#2563EB', dot: '#2563EB', label: 'Booking Open' },
    ended: { bg: colors.backgroundGrey, text: colors.textSecondary, dot: colors.textMuted, label: 'Session ended' },
  }[headerStatus];

  useEffect(() => {
    const d = DAYS[selectedDay].full;
    const dateStr = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
    if (scheduleCache[dateStr]) {
      const cached = scheduleCache[dateStr];
      setSelectedSession(cached.isOnLeave ? null : cached.sessions[0]?.id ?? null);
      return;
    }
    setScheduleFetching(true);
    getDoctorSchedule(doctor.id, dateStr, clinicId ?? undefined)
      .then(res => {
        const sessions = res.data ?? [];
        // Leave: flag on the response (or on every session); missing = not on leave
        const onLeave = res.isOnLeave === true || (sessions.length > 0 && sessions.every(x => x.isOnLeave === true));
        setScheduleCache(prev => ({ ...prev, [dateStr]: { sessions, isOnLeave: onLeave } }));
        setSelectedSession(onLeave ? null : sessions[0]?.id ?? null);
      })
      .catch(() => { })
      .finally(() => setScheduleFetching(false));
  }, [selectedDay]);

  const onDateChange = ({ date }: { date: any }) => {
    if (date) {
      const corrected = dayjs(date as never).add(1, 'hour');
      const local = new Date(corrected.year(), corrected.month(), corrected.date());
      const idx = DAYS.findIndex(day => day.full.toDateString() === local.toDateString());
      if (idx !== -1) setSelectedDay(idx);
      setShowCalendar(false);
    }
  };

  // Derived values for the booking summary card
  const selectedSession_obj = todaySessions.find(s => s.id === selectedSession);
  const selectedPatient_obj = patients.find(p => p.id === selectedPatient);

  // The left-column form content (shared between mobile and desktop)
  const formContent = (
    <>
      {/* Date picker */}
      <View style={styles.sectionHeader}>
        <Text allowFontScaling={false} style={styles.sectionTitle}>Select Date</Text>
        {Platform.OS === 'web' ? (
          // On web use the browser's native date input — no modal needed
          <View style={styles.calendarIconWrapper}>
            <CalendarIcon width={SIZE(20)} height={SIZE(20)} />
            {/* @ts-ignore */}
            <input
              type="date"
              min={dayjs(DAYS[0].full).format('YYYY-MM-DD')}
              max={dayjs(DAYS[DAYS.length - 1].full).format('YYYY-MM-DD')}
              value={dayjs(DAYS[selectedDay].full).format('YYYY-MM-DD')}
              onChange={(e: React.ChangeEvent<HTMLInputElement>) => {
                if (e.target.value) {
                  const picked = new Date(e.target.value + 'T12:00:00');
                  const idx = DAYS.findIndex(d => d.full.toDateString() === picked.toDateString());
                  if (idx !== -1) setSelectedDay(idx);
                }
              }}
              style={{ position: 'absolute', inset: 0, opacity: 0, width: '100%', height: '100%', cursor: 'pointer' }}
            />
          </View>
        ) : (
          <TouchableOpacity activeOpacity={0.7} onPress={() => setShowCalendar(true)}>
            <CalendarIcon width={SIZE(20)} height={SIZE(20)} />
          </TouchableOpacity>
        )}
      </View>
      <View style={styles.daysWrapper}>
      <ScrollView
        ref={daysScrollRef}
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.daysRow}
        scrollEventThrottle={16}
        onScroll={e => { const x = e.nativeEvent.contentOffset.x; setDaysScroll(p => ({ ...p, x })); }}
        onLayout={e => { const view = e.nativeEvent.layout.width; setDaysScroll(p => ({ ...p, view })); }}
        onContentSizeChange={w => setDaysScroll(p => ({ ...p, content: w }))}>
        {DAYS.map((d, i) => (
          (() => {
            const active = selectedDay === i;
            const available = isDayAvailable(d.full);
            return (
              <TouchableOpacity
                key={i}
                style={[styles.dayChip, !available && !active && styles.dayChipUnavailable, active && styles.dayChipActive]}
                onPress={() => setSelectedDay(i)}
                accessibilityLabel={`${d.weekday} ${d.dateMonth}${available ? ', available' : ', not available'}`}
                activeOpacity={0.8}>
                <Text allowFontScaling={false} style={[styles.dayLabel, !available && styles.dayTextUnavailable, active && styles.dayLabelActive]}>{i === 0 ? 'Today' : d.weekday}</Text>
                <Text allowFontScaling={false} style={[styles.dayDate, !available && styles.dayTextUnavailable, active && styles.dayLabelActive]}>{d.dateMonth}</Text>
                <View style={[styles.availDot, available ? (active ? styles.availDotActive : null) : styles.availDotHidden]} />
              </TouchableOpacity>
            );
          })()
        ))}
      </ScrollView>
      {/* Arrows float over the ends of the row and only show when there is more to scroll */}
      {Platform.OS === 'web' && canScrollDaysBack && (
        <TouchableOpacity
          style={[styles.daysArrow, styles.daysArrowLeft]}
          onPress={() => scrollDays(-1)}
          accessibilityLabel="Previous dates"
          activeOpacity={0.8}>
          <View style={{ transform: [{ rotate: '180deg' }] }}>
            <ArrowRight width={SIZE(16)} height={SIZE(16)} />
          </View>
        </TouchableOpacity>
      )}
      {Platform.OS === 'web' && canScrollDaysForward && (
        <TouchableOpacity
          style={[styles.daysArrow, styles.daysArrowRight]}
          onPress={() => scrollDays(1)}
          accessibilityLabel="Next dates"
          activeOpacity={0.8}>
          <ArrowRight width={SIZE(16)} height={SIZE(16)} />
        </TouchableOpacity>
      )}
      </View>

      {scheduleFetching ? (
        <View style={styles.slotCard}>
          <Text allowFontScaling={false} style={styles.slotTime}>Loading sessions...</Text>
        </View>
      ) : isOnLeave ? (
        <View style={styles.slotCard}>
          <Text allowFontScaling={false} style={styles.slotTime}>Doctor is on leave</Text>
          <Text allowFontScaling={false} style={[styles.slotTickets, { color: colors.danger }]}>No sessions on this day. Please pick another date.</Text>
        </View>
      ) : todaySessions.length > 0 ? (
        todaySessions.length === 1 ? (
          <View style={styles.slotCard}>
            <Text allowFontScaling={false} style={styles.slotTime}>{to12h(todaySessions[0].startTime)} - {to12h(todaySessions[0].stopTime)}</Text>
            <Text allowFontScaling={false} style={[styles.slotTickets, isSessionExpired(todaySessions[0]) && { color: colors.danger }]}>
              {sessionNote(todaySessions[0])}
            </Text>
          </View>
        ) : (
          <View style={styles.sessionList}>
            {todaySessions.map(s => (
              <TouchableOpacity key={s.id} style={styles.sessionRow} activeOpacity={0.8} onPress={() => setSelectedSession(s.id)}>
                <View style={[styles.radio, selectedSession === s.id && styles.radioActive]}>
                  {selectedSession === s.id && <View style={styles.radioDot} />}
                </View>
                <View style={{ flex: 1 }}>
                  <View style={styles.sessionRowInner}>
                    <Text allowFontScaling={false} style={styles.slotTime}>{to12h(s.startTime)} - {to12h(s.stopTime)}</Text>
                    <Text allowFontScaling={false} style={[styles.slotTickets, isSessionExpired(s) && { color: colors.danger }]}>
                      {sessionNote(s, 'available')}
                    </Text>
                  </View>
                </View>
              </TouchableOpacity>
            ))}
          </View>
        )
      ) : (
        <View style={styles.slotCard}>
          <Text allowFontScaling={false} style={styles.slotTime}>No sessions</Text>
          <Text allowFontScaling={false} style={[styles.slotTickets, { color: colors.danger }]}>Doctor is not available</Text>
        </View>
      )}

      {/* Select patient */}
      <Text allowFontScaling={false} style={styles.sectionTitle}>Select Patient</Text>
      <PatientSelector
        patients={patients.map(p => ({ id: p.id, name: p.name, phone: p.phoneNumber, age: p.dateOfBirth ? formatAge(p.dateOfBirth) : '—', gender: p.gender }))}
        selectedId={selectedPatient}
        onSelect={setSelectedPatient}
        showRadio
        onAddMember={() => (user ? setShowAddMember(true) : setShowLoginModal(true))}
      />
    </>
  );

  // Desktop right-column booking summary card
  const summaryCard = (
    <View style={styles.summaryCard}>
      <Text allowFontScaling={false} style={styles.summaryTitle}>Your booking</Text>
      <View style={styles.summaryDivider} />
      <View style={styles.summaryRow}>
        <Text allowFontScaling={false} style={styles.summaryLabel}>Doctor</Text>
        <Text allowFontScaling={false} style={styles.summaryValue}>{doctor.name}</Text>
      </View>
      <View style={styles.summaryRow}>
        <Text allowFontScaling={false} style={styles.summaryLabel}>Date</Text>
        <Text allowFontScaling={false} style={styles.summaryValue}>
          {DAYS[selectedDay].full.toLocaleDateString('en-US', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' })}
        </Text>
      </View>
      <View style={styles.summaryRow}>
        <Text allowFontScaling={false} style={styles.summaryLabel}>Session</Text>
        <Text allowFontScaling={false} style={styles.summaryValue}>
          {selectedSession_obj ? `${to12h(selectedSession_obj.startTime)} - ${to12h(selectedSession_obj.stopTime)}` : '—'}
        </Text>
      </View>
      <View style={styles.summaryRow}>
        <Text allowFontScaling={false} style={styles.summaryLabel}>Patient</Text>
        <Text allowFontScaling={false} style={styles.summaryValue}>{selectedPatient_obj?.name ?? '—'}</Text>
      </View>
      <View style={styles.summaryDivider} />
      <TouchableOpacity
        style={[styles.getTokenBtn, ((!!user && !selectedPatient) || loading || todaySessions.length === 0 || isOnLeave || isSessionExpired(selectedSession_obj ?? { stopTime: '00:00:00' })) && styles.getTokenBtnDisabled]}
        activeOpacity={0.8}
        disabled={(!!user && !selectedPatient) || loading || todaySessions.length === 0 || isOnLeave || isSessionExpired(selectedSession_obj ?? { stopTime: '00:00:00' })}
        onPress={handleGetToken}
      >
        <Text allowFontScaling={false} style={styles.getTokenBtnText}>{loading ? 'Booking...' : 'Get Token'}</Text>
      </TouchableOpacity>
    </View>
  );

  return (
    <GestureHandlerRootView style={styles.container}>
      {/* Private page (noindex, set in Navigation); the title is for the browser tab / share previews */}
      <FocusedHelmet>
        <title>{`Book ${doctor.name}${relevantCenters[0]?.name ? ` at ${relevantCenters[0].name}` : ''} | Aptly`}</title>
      </FocusedHelmet>
      <SafeAreaView style={styles.container}>
        <StatusBar barStyle="dark-content" backgroundColor={colors.white} />

        {/* Header — full width */}
        <View style={styles.header}>
          <TouchableOpacity onPress={() => goBackOrHome(navigation)} style={styles.backBtn} activeOpacity={0.7}>
            <BackArrow width={SIZE(26)} height={SIZE(26)} />
          </TouchableOpacity>
          <View style={styles.headerAvatar}>
            <Image
              source={doctor.profilePicture ? { uri: doctor.profilePicture } : require('../assets/images/doctor-profile.png')}
              style={styles.avatarImg}
            />
          </View>
          <View style={{ flex: 1 }}>
            <Text allowFontScaling={false} style={styles.title}>{doctor.name}</Text>
            {relevantCenters[0]?.name
              ? <Text allowFontScaling={false} style={styles.headerSubtitle}>
                  {doctor.specialties?.[0]?.name ? `${doctor.specialties[0].name} • ` : ''}{relevantCenters[0].name}
                </Text>
              : null}
          </View>
          {/* Short link straight to this booking page (for clinic posters / QR codes) */}
          <ShareButton
            url={bookingShortUrl(doctor.id, clinicId ?? relevantCenters[0]?.id)}
            title={`Book ${doctor.name}${relevantCenters[0]?.name ? ` at ${relevantCenters[0].name}` : ''} on Aptly`}
          />
        </View>
        <View style={styles.divider} />

        {isDesktop ? (
          // Desktop: 2-column layout inside a centred scroll
          <ScrollView contentContainerStyle={styles.desktopScrollContent} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
            <View style={styles.desktopLayout}>
              <View style={styles.desktopLeft}>
                {formContent}
              </View>
              <View style={styles.desktopRight}>
                {summaryCard}
              </View>
            </View>
          </ScrollView>
        ) : (
          // Mobile: single column + swipe footer
          <>
            <View style={styles.statusBar}>
              <Text allowFontScaling={false} style={styles.bookingTime} numberOfLines={1} ellipsizeMode="tail">
                {isOnLeave ? 'Doctor is on leave this day' : todaySessions.length ? `Available: ${todaySessions.map(s => `${to12h(s.startTime)} - ${to12h(s.stopTime)}`).join(', ')}` : 'No sessions this day'}
              </Text>
              <View style={styles.statusRight}>
                {isOnLeave ? (
                  <View style={[styles.statusBadge, { backgroundColor: colors.cancelledBg }]}>
                    <View style={[styles.statusDot, { backgroundColor: colors.cancelledDot }]} />
                    <Text allowFontScaling={false} style={[styles.statusText, { color: colors.cancelledDot }]}>On Leave</Text>
                  </View>
                ) : (
                  <View style={[styles.statusBadge, { backgroundColor: headerBadge.bg }]}>
                    <View style={[styles.statusDot, { backgroundColor: headerBadge.dot }]} />
                    <Text allowFontScaling={false} style={[styles.statusText, { color: headerBadge.text }]}>{headerBadge.label}</Text>
                  </View>
                )}
                <DownArrowGrey width={SIZE(20)} height={SIZE(20)} />
              </View>
            </View>
            <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false} keyboardShouldPersistTaps="handled">
              <View style={styles.content}>
                {formContent}
              </View>
            </ScrollView>
            <View style={styles.stickyFooter}>
              <View style={styles.centeredContainer}>
                {Platform.OS === 'web' ? (
                  <PrimaryButton
                    label={loading ? 'Booking...' : 'Confirm Appointment'}
                    onPress={handleGetToken}
                    disabled={(!!user && !selectedPatient) || loading || todaySessions.length === 0 || isOnLeave || isSessionExpired(todaySessions.find(s => s.id === selectedSession) ?? { stopTime: '00:00:00' })}
                    loading={loading}
                  />
                ) : (
                  <SwipeToBook
                    disabled={(!!user && !selectedPatient) || loading || todaySessions.length === 0 || isOnLeave || isSessionExpired(todaySessions.find(s => s.id === selectedSession) ?? { stopTime: '00:00:00' })}
                    onSwipeComplete={handleGetToken}
                  />
                )}
              </View>
            </View>
          </>
        )}
      </SafeAreaView>

      <Modal visible={showCalendar && Platform.OS !== 'web'} transparent animationType="slide" onRequestClose={() => setShowCalendar(false)}>
        <View style={styles.calendarOverlay}>
          <View style={styles.calendarSheet}>
            <View style={styles.calendarHeader}>
              <TouchableOpacity onPress={() => setShowCalendar(false)}>
                <Text allowFontScaling={false} style={styles.calendarCancelBtn}>Cancel</Text>
              </TouchableOpacity>
            </View>
            <DateTimePicker
              mode="single"
              date={dayjs(`${dayjs(DAYS[selectedDay].full).format('YYYY-MM-DD')}T12:00:00`)}
              minDate={dayjs(`${dayjs(DAYS[0].full).format('YYYY-MM-DD')}T12:00:00`)}
              maxDate={dayjs(`${dayjs(DAYS[DAYS.length - 1].full).format('YYYY-MM-DD')}T12:00:00`)}
              onChange={onDateChange}
              styles={{
                selected: { backgroundColor: colors.primary, borderRadius: SIZE(20) },
                selected_label: { color: colors.white, fontFamily: 'Manrope-SemiBold' },
                day_label: { fontFamily: 'Manrope-Regular', color: colors.textPrimary },
                disabled: { opacity: 0.3 },
                disabled_label: { fontFamily: 'Manrope-Regular', color: colors.textSecondary, textDecorationLine: 'line-through' },
                weekday_label: { fontFamily: 'Manrope-Medium', color: colors.textSecondary },
                month_selector_label: { fontFamily: 'Manrope-SemiBold', color: colors.textPrimary },
                year_selector_label: { fontFamily: 'Manrope-SemiBold', color: colors.textPrimary },
              }}
            />
          </View>
        </View>
      </Modal>

      <BottomModal visible={showAddMember} onClose={() => setShowAddMember(false)} variant="bottom">
        <Text allowFontScaling={false} style={styles.addMemberTitle}>Add Member</Text>
        <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={{ width: '100%', flex: 1 }}>
          <View style={{ gap: SIZE(12), flex: 1 }}>
            <AppInput value={memberName} onChangeText={setMemberName} placeholder="Full name" />
            <AppInput value={memberPhone} onChangeText={setMemberPhone} placeholder="Phone number" keyboardType="phone-pad" prefix="+91" />
            <View style={styles.memberRow}>
              <View style={{ flex: 1 }}><AppDropdown options={['Male', 'Female']} value={memberGender} onSelect={setMemberGender} placeholder="Gender" /></View>
              <View style={{ flex: 1 }}><AppInput value={memberAge} onChangeText={text => setMemberAge(text.replace(/[^0-9]/g, ''))} placeholder="Age" keyboardType="numeric" maxLength={3} /></View>
            </View>
          </View>
          <PrimaryButton
            label="Continue"
            onPress={handleAddMember}
            disabled={!memberName || !memberPhone || !memberGender || !(parseInt(memberAge) > 0 && parseInt(memberAge) < 120) || addingMember}
            loading={addingMember}
          />
        </KeyboardAvoidingView>
      </BottomModal>

      <LoginModal
        visible={showLoginModal}
        onClose={() => setShowLoginModal(false)}
        message="Please login to confirm your booking."
      />
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({
  loaderScreen: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: SIZE(12),
    backgroundColor: colors.white,
  },
  loaderText: {
    fontFamily: 'Manrope-Medium',
    fontSize: SIZE(14),
    color: colors.textSecondary,
  },
  loaderLink: {
    fontFamily: 'Manrope-SemiBold',
    fontSize: SIZE(14),
    color: colors.primary,
  },
  container: { flex: 1, backgroundColor: colors.white },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    ...headerSidePadding(16),
    paddingVertical: SIZE(12),
    gap: SIZE(10),
  },
  backBtn: { width: SIZE(26) },
  headerAvatar: {
    width: SIZE(42),
    height: SIZE(42),
    borderRadius: SIZE(21),
    backgroundColor: colors.backgroundLight,
    overflow: 'hidden',
  },
  title: {
    fontFamily: 'Manrope-Bold',
    fontSize: SIZE(20),
    color: colors.textPrimary,
  },
  headerSubtitle: {
    fontFamily: 'Manrope-Regular',
    fontSize: SIZE(12),
    color: colors.textSecondary,
    marginTop: SIZE(1),
  },
  headerType: {
    fontFamily: 'Manrope-Regular',
    fontSize: SIZE(12),
    color: colors.textSecondary,
    marginTop: SIZE(1),
  },
  divider: { height: 1, backgroundColor: colors.border },
  statusBar: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: colors.cardBorder,
    paddingHorizontal: SIZE(18),
    paddingVertical: SIZE(10),
  },
  bookingTime: {
    fontFamily: 'Manrope-Regular',
    fontSize: SIZE(11),
    color: colors.textSecondary,
    flex: 1,
    marginRight: SIZE(8),
  },
  statusRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SIZE(6),
    flexShrink: 0,
  },
  statusBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SIZE(4),
    backgroundColor: colors.successLight,
    paddingHorizontal: SIZE(8),
    paddingVertical: SIZE(4),
    borderRadius: SIZE(20),
  },
  statusDot: {
    width: SIZE(6),
    height: SIZE(6),
    borderRadius: SIZE(3),
    backgroundColor: colors.successDot,
  },
  statusText: {
    fontFamily: 'Manrope-Medium',
    fontSize: SIZE(11),
    color: colors.successText,
  },
  scrollContent: {
    alignItems: 'center',
  },
  content: {
    padding: SIZE(18),
    gap: SIZE(16),
    width: '100%',
    maxWidth: 1240,
  },
  centeredContainer: {
    width: '100%',
    maxWidth: 1240,
    alignSelf: 'center',
  },
  // Desktop 2-column layout
  desktopScrollContent: {
    alignItems: 'center',
    paddingVertical: SIZE(24),
    paddingHorizontal: SIZE(24),
  },
  desktopLayout: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: SIZE(24),
    width: '100%',
    maxWidth: 1240,
  },
  desktopLeft: {
    flex: 1,
    gap: SIZE(16),
  },
  desktopRight: {
    width: SIZE(300),
    flexShrink: 0,
  },
  summaryCard: {
    borderRadius: SIZE(16),
    borderWidth: 1,
    borderColor: colors.cardBorderLight,
    backgroundColor: colors.white,
    padding: SIZE(20),
    gap: SIZE(12),
  },
  summaryTitle: {
    fontFamily: 'Manrope-Bold',
    fontSize: SIZE(16),
    color: colors.textPrimary,
  },
  summaryDivider: {
    height: 1,
    backgroundColor: colors.border,
  },
  summaryRow: {
    gap: SIZE(2),
  },
  summaryLabel: {
    fontFamily: 'Manrope-Regular',
    fontSize: SIZE(11),
    color: colors.textSecondary,
  },
  summaryValue: {
    fontFamily: 'Manrope-SemiBold',
    fontSize: SIZE(14),
    color: colors.textPrimary,
  },
  sessionRowInner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    flex: 1,
  },
  doctorRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SIZE(12),
    padding: SIZE(14),
    borderRadius: SIZE(12),
    borderWidth: 1,
    borderColor: colors.cardBorderLight,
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
  doctorName: {
    fontFamily: 'Manrope-SemiBold',
    fontSize: SIZE(15),
    color: colors.textPrimary,
  },
  doctorMeta: {
    fontFamily: 'Manrope-Regular',
    fontSize: SIZE(12),
    color: colors.textSecondary,
    marginTop: SIZE(2),
  },
  doctorType: {
    fontFamily: 'Manrope-Regular',
    fontSize: SIZE(12),
    color: colors.textSecondary,
    marginTop: SIZE(2),
  },
  doctorHospital: {
    fontFamily: 'Manrope-Regular',
    fontSize: SIZE(11),
    color: colors.textMuted,
    marginTop: SIZE(2),
  },
  sectionTitle: {
    fontFamily: 'Manrope-SemiBold',
    fontSize: SIZE(15),
    color: colors.textPrimary,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  slotCard: {
    borderRadius: SIZE(12),
    borderWidth: 1,
    borderColor: colors.cardBorderLight,
    padding: SIZE(14),
  },
  sessionList: {
    borderRadius: SIZE(12),
    borderWidth: 1,
    borderColor: colors.cardBorderLight,
    overflow: 'hidden',
  },
  sessionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SIZE(12),
    padding: SIZE(14),
    borderBottomWidth: 1,
    borderBottomColor: colors.cardBorderLight,
  },
  radio: {
    width: SIZE(20),
    height: SIZE(20),
    borderRadius: SIZE(10),
    borderWidth: 2,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  radioActive: { borderColor: colors.primary },
  radioDot: {
    width: SIZE(10),
    height: SIZE(10),
    borderRadius: SIZE(5),
    backgroundColor: colors.primary,
  },
  slotTime: {
    fontFamily: 'Manrope-SemiBold',
    fontSize: SIZE(15),
    color: colors.textPrimary,
  },
  slotTickets: {
    fontFamily: 'Manrope-Medium',
    fontSize: SIZE(13),
    color: colors.available,
    marginTop: SIZE(4),
  },
  patientsContainer: {
    borderRadius: SIZE(12),
    borderWidth: 1,
    borderColor: colors.cardBorderLight,
    overflow: 'hidden',
  },
  patientCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SIZE(12),
    padding: SIZE(14),
  },
  patientCardBorder: {
    borderBottomWidth: 1,
    borderBottomColor: colors.cardBorderLight,
  },
  patientDivider: {
    height: 1,
    backgroundColor: colors.cardBorder,
    marginHorizontal: SIZE(14),
  },
  addMemberBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: SIZE(8),
    paddingVertical: SIZE(10),
    paddingHorizontal: SIZE(13),
    borderRadius: SIZE(12),
    borderWidth: 1,
    borderColor: colors.primaryBorder,
  },
  addMemberText: {
    fontFamily: 'Manrope-SemiBold',
    fontSize: SIZE(14),
    color: colors.primaryAccent,
  },
  patientName: {
    fontFamily: 'Manrope-SemiBold',
    fontSize: SIZE(15),
    color: colors.textPrimary,
    marginTop: SIZE(-2),
  },
  patientMeta: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SIZE(6),
  },
  metaText: {
    fontFamily: 'Manrope-Regular',
    fontSize: SIZE(12),
    color: colors.textSecondary,
  },
  metaDot: {
    fontFamily: 'Manrope-Regular',
    fontSize: SIZE(14),
    color: colors.cardBorder,
  },
  daysWrapper: {
    position: 'relative',
    justifyContent: 'center',
  },
  daysArrow: {
    position: 'absolute',
    top: '50%',
    marginTop: -SIZE(16),
    width: SIZE(32),
    height: SIZE(32),
    borderRadius: SIZE(16),
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.white,
    borderWidth: 1,
    borderColor: colors.inputBg,
    shadowColor: '#000',
    shadowOpacity: 0.12,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
    elevation: 3,
    zIndex: 1,
  },
  daysArrowLeft: { left: -SIZE(4) },
  daysArrowRight: { right: -SIZE(4) },
  dayChipUnavailable: {
    opacity: 0.55,
  },
  dayTextUnavailable: {
    color: colors.textMuted,
  },
  availDot: {
    width: SIZE(5),
    height: SIZE(5),
    borderRadius: SIZE(3),
    marginTop: SIZE(4),
    backgroundColor: colors.onlineIndicator,
  },
  availDotActive: { backgroundColor: colors.white },
  availDotHidden: { backgroundColor: 'transparent' },
  daysRow: {
    flexDirection: 'row',
    gap: SIZE(8),
  },
  dayChip: {
    alignItems: 'center',
    paddingVertical: SIZE(10),
    paddingHorizontal: SIZE(12),
    borderRadius: SIZE(10),
    backgroundColor: colors.inputBg,
  },
  dayChipActive: {
    backgroundColor: colors.primary,
  },
  dayLabel: {
    fontFamily: 'Manrope-Regular',
    fontSize: SIZE(11),
    color: colors.textSecondary,
  },
  dayDate: {
    fontFamily: 'Manrope-SemiBold',
    fontSize: SIZE(14),
    color: colors.textPrimary,
    marginTop: SIZE(2),
  },
  dayLabelActive: { color: colors.white },
  slotsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: SIZE(10),
  },
  slotChip: {
    paddingHorizontal: SIZE(16),
    paddingVertical: SIZE(10),
    borderRadius: SIZE(8),
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.white,
  },
  slotChipActive: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  slotText: {
    fontFamily: 'Manrope-Medium',
    fontSize: SIZE(13),
    color: colors.textPrimary,
  },
  slotTextActive: { color: colors.white },
  stickyFooter: {
    paddingHorizontal: SIZE(18),
    paddingVertical: SIZE(12),
    borderTopWidth: 1,
    borderTopColor: colors.border,
    backgroundColor: colors.white,
    alignItems: 'center',
  },
  getTokenBtn: {
    backgroundColor: colors.primary,
    paddingVertical: SIZE(14),
    borderRadius: SIZE(12),
    alignItems: 'center',
  },
  getTokenBtnDisabled: { opacity: 0.5 },
  getTokenBtnText: {
    fontFamily: 'Manrope-SemiBold',
    fontSize: SIZE(15),
    color: colors.white,
  },
  confirmBtn: {
    backgroundColor: colors.primary,
    paddingVertical: SIZE(10),
    paddingHorizontal: SIZE(10),
    borderRadius: SIZE(12),
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  swipeIcon: {
    width: SIZE(36),
    height: SIZE(36),
    borderRadius: SIZE(8),
    backgroundColor: colors.white,
    alignItems: 'center',
    justifyContent: 'center',
  },
  confirmBtnDisabled: { opacity: 0.5 },
  confirmBtnText: {
    flex: 1,
    fontFamily: 'Manrope-SemiBold',
    fontSize: SIZE(15),
    color: colors.white,
    textAlign: 'center',
  },
  calendarIconWrapper: {
    position: 'relative',
  },
  calendarOverlay: {
    flex: 1,
    justifyContent: 'flex-end',
    backgroundColor: 'rgba(0,0,0,0.3)',
  },
  calendarSheet: {
    backgroundColor: colors.white,
    borderTopLeftRadius: SIZE(16),
    borderTopRightRadius: SIZE(16),
    paddingBottom: SIZE(24),
    paddingHorizontal: SIZE(8),
  },
  calendarHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingHorizontal: SIZE(12),
    paddingVertical: SIZE(14),
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
  },
  calendarCancelBtn: {
    fontFamily: 'Manrope-Medium',
    fontSize: SIZE(16),
    color: colors.textSecondary,
  },
  addMemberTitle: {
    fontFamily: 'Manrope-SemiBold',
    fontSize: SIZE(18),
    color: colors.textPrimary,
    marginBottom: SIZE(16),
    alignSelf: 'flex-start',
  },
  memberRow: { flexDirection: 'row', gap: SIZE(12) },
});
