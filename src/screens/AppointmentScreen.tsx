import React, { useState, useCallback, useRef, useEffect } from 'react';
import {
  View,
  Text,
  Image,
  FlatList,
  TouchableOpacity,
  StyleSheet,
  StatusBar,
  ActivityIndicator,
  RefreshControl,
  Platform,
  useWindowDimensions,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation, useFocusEffect } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { RootStackParamList } from '../navigations/Navigation';
import colors from '../themes/colors';
import { SIZE } from '../themes/sizes';
import { headerSidePadding } from '../utils/layout';
import AppointmentCard from '../components/AppointmentCard';
import DesktopNavHeader from '../components/DesktopNavHeader';
import BackArrow from '../assets/icons/back-arrows.svg';
import { getQrFlow } from '../utils/qrFlow';
import { getAppointments, Appointment, AppointmentStatusFilter } from '../services/api';
import type { AppointmentCardStatus } from '../components/AppointmentCard';
import { useTracking } from '../context/TrackingContext';
const upcomingImg = require('../assets/images/appointment-upcoming.png');
const completedImg = require('../assets/images/appointment-completed.png');
const cancelledImg = require('../assets/images/appointment-cancelled.png');

type Nav = NativeStackNavigationProp<RootStackParamList>;
type Tab = 'Upcoming' | 'Completed' | 'Cancelled';
const TABS: Tab[] = ['Upcoming', 'Completed', 'Cancelled'];

const EMPTY_CONFIG: Record<Tab, { image: any; title: string; description: string }> = {
  Upcoming: {
    image: upcomingImg,
    title: 'No Appointments Yet',
    description: 'Book your first appointment with nearby clinics and doctors.',
  },
  Completed: {
    image: completedImg,
    title: 'No Completed Appointments',
    description: "Appointments you've completed will appear here for easy reference.",
  },
  Cancelled: {
    image: cancelledImg,
    title: 'No Cancelled Appointments',
    description: "Great! You haven't cancelled any appointments.",
  },
};

/** Tab → GET /appointments?status= */
const TAB_STATUS: Record<Tab, AppointmentStatusFilter> = {
  Upcoming: 'pending',
  Completed: 'completed',
  Cancelled: 'cancelled',
};
const PAGE_SIZE = 20;
/** Safety cap when skipping older pending appointments to reach today's. */
const MAX_UPCOMING_PAGES = 10;

const localToday = () => {
  const n = new Date();
  return `${n.getFullYear()}-${String(n.getMonth() + 1).padStart(2, '0')}-${String(n.getDate()).padStart(2, '0')}`;
};
const apptDay = (a: Appointment) => (a.appointmentDate ?? '').split('T')[0];

/**
 * Card status. For today's pending appointments the backend decides:
 * ended (clinic pressed Stop) → Session ended, isLive → Live,
 * past start but not live → Starting Shortly, else Upcoming.
 * Old backend without isLive / sessionStatus: clock window as before.
 */
function getListStatus(item: Appointment, today: string): AppointmentCardStatus {
  const mapped = statusMap[item.tokenStatus] ?? 'Upcoming';
  if (item.appointmentDate.split('T')[0] !== today || item.tokenStatus !== 'pending') return mapped;
  const sched = item.schedule;
  const nowMins = new Date().getHours() * 60 + new Date().getMinutes();
  const [sh, sm] = (sched?.startTime ?? '').split(':').map(Number);
  const [eh, em] = (sched?.stopTime ?? '').split(':').map(Number);
  const pastStart = nowMins >= sh * 60 + (sm || 0);
  if (sched?.sessionStatus === 'ended') return 'Ended';
  if (sched?.isLive === true || sched?.sessionStatus === 'live') return 'Live';
  const backendKnows = sched?.sessionStatus !== undefined || sched?.isLive !== undefined;
  if (!backendKnows) {
    return pastStart && nowMins <= eh * 60 + (em || 0) ? 'Live' : 'Upcoming';
  }
  return pastStart ? 'NotStarted' : 'Upcoming';
}

const statusMap: Record<
  string,
  'Upcoming' | 'Completed' | 'Cancelled' | 'Live'
> = {
  pending: 'Upcoming',
  active: 'Live',
  ongoing: 'Live',
  completed: 'Completed',
  done: 'Completed',
  cancelled: 'Cancelled',
};

export default function AppointmentScreen() {
  const navigation = useNavigation<Nav>();
  // Opened from the QR clinic page's "Appointments" link: Back returns to that clinic.
  // A normal visit (app.aptly.care) keeps the usual tabs and no Back button.
  const rootNav = (navigation as any).getParent?.();
  const backToClinic = (() => {
    if (Platform.OS !== 'web' || !getQrFlow()) return false;
    const st = rootNav?.getState?.();
    const i = st?.routes?.findIndex((r: any) => r.name === 'Main') ?? -1;
    return i > 0 && st.routes[i - 1].name === 'HospitalDetail';
  })();
  const goBackToClinic = () => rootNav?.goBack();
  const { width: screenWidth } = useWindowDimensions();
  const isDesktop = Platform.OS === 'web' && screenWidth >= 768;
  // Cards need ~340px: 1 column on phones, 2 on tablets, 3 on wide screens
  const MIN_CARD_WIDTH = 340;
  const listWidth = Math.min(screenWidth, 1240) - 32;
  const columns = Math.max(1, Math.min(3, Math.floor((listWidth + 12) / (MIN_CARD_WIDTH + 12))));
  const { trackData } = useTracking();
  const [tab, setTab] = useState<Tab>('Upcoming');
  const [appointments, setAppointments] = useState<Appointment[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);

  // Current tab for the focus effect (so a tab switch doesn't re-run it → one request per switch)
  const tabRef = useRef<Tab>('Upcoming');
  // Ignore responses for a tab the user already left
  const requestId = useRef(0);

  /**
   * Upcoming = pending appointments for today and later (same as the mobile app).
   * The API has no date filter for patients and returns pending OLDEST first, so
   * page 1 can be all past dates. Skip pages that are entirely in the past
   * (up to MAX_UPCOMING_PAGES), then page normally.
   */
  const fetchUpcoming = async (startPage: number) => {
    const today = localToday();
    const found: Appointment[] = [];
    let p = startPage;
    let more = true;
    for (let i = 0; i < MAX_UPCOMING_PAGES && more; i++, p++) {
      const res = await getAppointments(p, PAGE_SIZE, 'pending');
      const data = res.data ?? [];
      found.push(...data.filter(a => apptDay(a) >= today));
      more = res.pagination ? res.pagination.hasNextPage === true : data.length === PAGE_SIZE;
      // Reached today or later: this page is usable, stop; scrolling loads more.
      if (found.length > 0) {
        p++;
        break;
      }
    }
    return { data: found, lastPage: p - 1, hasMore: more };
  };

  /** One request per tab: GET /appointments?status=pending|completed|cancelled */
  const fetchPage = (p: number, reset = false, forTab: Tab = tabRef.current) => {
    if (p === 1) reset ? setRefreshing(true) : setLoading(true);
    else setLoadingMore(true);
    const reqId = p === 1 ? ++requestId.current : requestId.current;
    const load =
      forTab === 'Upcoming'
        ? fetchUpcoming(p)
        : getAppointments(p, PAGE_SIZE, TAB_STATUS[forTab]).then(res => {
            const data = res.data ?? [];
            return {
              data,
              lastPage: p,
              hasMore: res.pagination ? res.pagination.hasNextPage === true : data.length === PAGE_SIZE,
            };
          });
    load
      .then(({ data, lastPage, hasMore: more }) => {
        if (reqId !== requestId.current) return;
        setAppointments(prev => (p === 1 ? data : [...prev, ...data]));
        setHasMore(more);
        setPage(lastPage);
      })
      .catch(() => {})
      .finally(() => {
        if (reqId !== requestId.current) return;
        setLoading(false);
        setRefreshing(false);
        setLoadingMore(false);
      });
  };

  const switchTab = (t: Tab) => {
    if (t === tabRef.current) return;
    tabRef.current = t;
    setTab(t);
    setAppointments([]);
    setHasMore(true);
    fetchPage(1, false, t);
  };

  useFocusEffect(
    useCallback(() => {
      fetchPage(1);
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []),
  );

  // Pages mix all tabs, so one tab can get only a few cards per page. When they don't fill
  // the screen there is nothing to scroll and "load more" never fires (worst with 3 columns),
  // so keep loading pages until the tab has enough cards or there are no more.
  useEffect(() => {
    if (loading || loadingMore || refreshing || !hasMore) return;
    if (filtered.length < columns * 4) fetchPage(page + 1);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loading, loadingMore, refreshing, hasMore, page, tab, columns, appointments.length]);

  const _td = new Date();
  const today = `${_td.getFullYear()}-${String(_td.getMonth() + 1).padStart(2, '0')}-${String(_td.getDate()).padStart(2, '0')}`;
  // Past dates are already dropped while loading (fetchUpcoming); other tabs: as returned
  const filtered = appointments;

  return (
    <SafeAreaView style={styles.container} edges={['top', 'left', 'right']}>
      <StatusBar barStyle="dark-content" backgroundColor={colors.white} />
      {isDesktop ? (
        <DesktopNavHeader active="Appointments" onBack={backToClinic ? goBackToClinic : undefined} />
      ) : (
        <View style={styles.header}>
          {backToClinic && (
            <TouchableOpacity onPress={goBackToClinic} style={styles.headerBack} activeOpacity={0.7} accessibilityLabel="Back">
              <BackArrow width={SIZE(22)} height={SIZE(22)} />
            </TouchableOpacity>
          )}
          <Text allowFontScaling={false} style={styles.title}>
            Appointments
          </Text>
          {backToClinic && <View style={styles.headerBack} />}
        </View>
      )}

      <View style={[styles.tabs, isDesktop && styles.tabsDesktop]}>
        {TABS.map(t => (
          <TouchableOpacity
            key={t}
            style={styles.tab}
            onPress={() => switchTab(t)}
            activeOpacity={0.8}
          >
            <Text
              allowFontScaling={false}
              style={[styles.tabText, tab === t && styles.tabTextActive]}
            >
              {t}
            </Text>
            {tab === t && <View style={styles.tabUnderline} />}
          </TouchableOpacity>
        ))}
      </View>

      {loading ? (
        <ActivityIndicator
          style={{ marginTop: SIZE(40) }}
          color={colors.primary}
        />
      ) : (
        <FlatList
          // numColumns can't change on the fly; a new key remounts the list when it does
          key={`cols-${columns}`}
          // Empty fillers complete the last row so its cards keep the same width
          data={filtered.length % columns === 0
            ? filtered
            : [...filtered, ...Array.from({ length: columns - (filtered.length % columns) }, () => null as unknown as Appointment)]}
          keyExtractor={(item, i) => item?.id ?? `filler-${i}`}
          numColumns={columns}
          columnWrapperStyle={columns > 1 ? styles.columnWrapper : undefined}
          contentContainerStyle={[styles.list, isDesktop && styles.listDesktop, filtered.length === 0 && styles.listEmpty]}
          showsVerticalScrollIndicator={false}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => fetchPage(1, true)} colors={[colors.primary]} tintColor={colors.primary} />}
          onEndReached={() => {
            if (hasMore && !loadingMore && !loading) fetchPage(page + 1);
          }}
          onEndReachedThreshold={0.3}
          ListFooterComponent={
            loadingMore ? (
              <ActivityIndicator
                style={{ marginVertical: SIZE(16) }}
                color={colors.primary}
              />
            ) : null
          }
          ListEmptyComponent={() => {
            const { image, title, description } = EMPTY_CONFIG[tab];
            return (
              <View style={styles.emptyContainer}>
                <View style={styles.emptyInner}>
                  <Image source={image} style={styles.emptyImage} resizeMode="contain" />
                  <Text allowFontScaling={false} style={styles.emptyTitle}>{title}</Text>
                  <Text allowFontScaling={false} style={styles.emptyDescription}>{description}</Text>
                </View>
              </View>
            );
          }}
          renderItem={({ item }) => {
            if (!item) return <View style={styles.gridItem} />;
            const liveAppt = trackData?.appointments.find(
              a => a.id === item.id,
            );
            const status = getListStatus(item, today);
            const liveToken = liveAppt?.tokenNumber ?? item.tokenNumber;
            const formatDate = (d: string) => {
              const dt = new Date(d);
              return `${String(dt.getDate()).padStart(
                2,
                '0',
              )} ${dt.toLocaleDateString('en-US', {
                month: 'short',
              })} ${dt.getFullYear()}`;
            };
            const formatTime = (t: string) => {
              const [h, m] = t.split(':').map(Number);
              return m === 0
                ? `${h % 12 || 12}${h >= 12 ? 'pm' : 'am'}`
                : `${h % 12 || 12}:${String(m).padStart(2, '0')}${
                    h >= 12 ? 'pm' : 'am'
                  }`;
            };
            const start = item.schedule?.startTime
              ? formatTime(item.schedule.startTime)
              : '';
            const stop = item.schedule?.stopTime
              ? formatTime(item.schedule.stopTime)
              : '';
            const time = start && stop ? `${start} - ${stop}` : '';
            const date = formatDate(item.appointmentDate);
            return (
              <View style={styles.gridItem}>
                <TouchableOpacity
                  activeOpacity={0.9}
                  style={{ flex: 1 }}
                  onPress={() =>
                    navigation.navigate('AppointmentDetail', {
                      id: item.id,
                      doctor: item.doctor.name,
                      type: item.doctor.specialties[0]?.name ?? '',
                      hospital: item.medicalCenter.name,
                      date,
                      time,
                      token: liveToken,
                      status,
                    })
                  }
                >
                  <AppointmentCard
                    doctor={item.doctor.name}
                    type={item.doctor.specialties[0]?.name ?? ''}
                    hospital={item.medicalCenter.name}
                    date={date}
                    time={time}
                    token={liveToken}
                    status={status}
                    avatar={item.doctor.profilePicture}
                    clinicAvatar={item.medicalCenter.profilePicture}
                  />
                </TouchableOpacity>
              </View>
            );
          }}
        />
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.white },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    ...headerSidePadding(16),
    paddingVertical: SIZE(12),
  },
  headerBack: { width: SIZE(32), height: SIZE(32), justifyContent: 'center' },
  title: {
    fontFamily: 'Manrope-SemiBold',
    fontSize: SIZE(16),
    color: colors.textPrimary,
    flex: 1,
    textAlign: 'center',
  },
  tabs: {
    flexDirection: 'row',
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    paddingHorizontal: SIZE(18),
    marginTop: SIZE(10),
    marginBottom: SIZE(16),
  },
  // Wide web: tabs sit in the same centred column as the header and list
  tabsDesktop: {
    width: '100%',
    maxWidth: 1240,
    alignSelf: 'center',
    paddingHorizontal: 24,
    marginTop: 16,
    marginBottom: 16,
  },
  listDesktop: { paddingHorizontal: 24 },
  tab: { flex: 1, alignItems: 'center' },
  tabText: {
    fontFamily: 'Manrope-Medium',
    fontSize: SIZE(14),
    color: colors.textSecondary,
  },
  tabTextActive: {
    fontFamily: 'Manrope-SemiBold',
    color: colors.accent,
  },
  tabUnderline: {
    height: 4,
    width: '100%',
    backgroundColor: colors.accent,
    borderRadius: 20,
    marginTop: SIZE(6),
  },
  list: {
    paddingHorizontal: 16,
    gap: SIZE(12),
    paddingBottom: SIZE(24),
    alignSelf: 'center',
    width: '100%',
    maxWidth: 1240,
  },
  listEmpty: { flexGrow: 1 },
  columnWrapper: {
    gap: SIZE(12),
  },
  gridItem: {
    flex: 1,
  },
  emptyContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emptyInner: {
    width: SIZE(200),
    alignItems: 'center',
    gap: SIZE(8),
  },
  emptyImage: {
    width: SIZE(139),
    height: SIZE(139),
  },
  emptyTitle: {
    fontFamily: 'Manrope-SemiBold',
    fontSize: SIZE(14),
    color: '#00001D',
    textAlign: 'center',
  },
  emptyDescription: {
    fontFamily: 'Manrope-Medium',
    fontSize: SIZE(12),
    color: colors.textSecondary,
    textAlign: 'center',
  },
});
