import React, { useState, useEffect, useCallback, useRef } from 'react';
import { goBackOrHome } from '../utils/goBack';
import { isQrFlowClinic, subscribeQrFlow } from '../utils/qrFlow';
import FocusedHelmet from '../components/FocusedHelmet';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  StatusBar,
  Image,
  ActivityIndicator,
  ScrollView,
  Linking,
  Alert,
  Platform,
  useWindowDimensions,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation, useRoute, RouteProp, useFocusEffect, useNavigationState } from '@react-navigation/native';
import ClinicPhotoStrip from '../components/ClinicPhotoStrip';
import PhotoViewer from '../components/PhotoViewer';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { RootStackParamList } from '../navigations/Navigation';
import colors from '../themes/colors';
import { SIZE } from '../themes/sizes';
import BackArrow from '../assets/icons/back-arrows.svg';
import ShareButton from '../components/ShareButton';
import LocationIcon from '../assets/icons/location-icon.svg';
import PhoneIcon from '../assets/icons/phone-icon-blue.svg';
import MapIcon from '../assets/icons/map-icon-blue.svg';
import WhatsAppIcon from '../components/WhatsAppIcon';
import NotificationIcon from '../assets/icons/notification-icon-grey.svg';
import DoctorCard from '../components/DoctorCard';
import { groupDoctorsByDay } from '../utils/schedule';
import LoginModal from '../components/LoginModal';
import AppPromoBanner from '../components/AppPromoBanner';
import ClinicHeaderLogo from '../components/ClinicHeaderLogo';
import ProfileDropdown from '../components/ProfileDropdown';
import { headerSidePadding } from '../utils/layout';
import { useAuth } from '../context/AuthContext';
import { buildClinicSchema, buildBreadcrumbSchema, clinicPageMeta, schemaToString, BASE_URL, ogImageUrl } from '../utils/seo';
import { getClinic, getDoctor } from '../services/api';
import type { Clinic } from '../services/api';
import { useLocation } from '../context/LocationContext';
import { getDistance } from '../utils/getDistance';

type RouteT = RouteProp<RootStackParamList, 'HospitalDetail'>;
type Nav = NativeStackNavigationProp<RootStackParamList>;

const BEFORE_YOU_VISIT = [
  'Carry previous medical reports',
  'Appointment confirmation required',
  'Bring a valid ID proof',
  'Emergency cases handled separately',
];

const to12h = (time: string) => {
  const [h, m] = time.split(':').map(Number);
  return `${h % 12 || 12}:${String(m).padStart(2, '0')} ${h >= 12 ? 'PM' : 'AM'}`;
};

export default function HospitalDetailScreen() {
  const navigation = useNavigation<Nav>();
  const { params } = useRoute<RouteT>();
  const { id, name, specialty, location } = params;
  const { width: screenWidth } = useWindowDimensions();
  const isDesktop = screenWidth >= 768;
  // Two doctor cards side by side only when the left column is wide enough for them
  const twoColumnDoctors = screenWidth >= 1200;
  const { location: userLocation } = useLocation();
  const { user } = useAuth();
  const [showLoginModal, setShowLoginModal] = useState(false);
  // Opened from this clinic's QR / link (app.aptly.care/c/<id>): stay in the clinic's
  // booking flow until a booking is made → no in-app Back / Home / Appointments here.
  // (The browser's own Back button is not blocked.)
  // Only the page the link opened (first screen in the history) is locked; reached
  // from any other screen in the app, the clinic page always has its Back button.
  const routeKey = useRoute().key;
  const isFirstScreen = useNavigationState(state => state?.routes?.[0]?.key === routeKey);
  const [qrFlowClinic, setQrFlowClinic] = useState(() => isQrFlowClinic(id));
  useEffect(() => {
    setQrFlowClinic(isQrFlowClinic(id));
    return subscribeQrFlow(() => setQrFlowClinic(isQrFlowClinic(id)));
  }, [id]);
  const qrLocked = qrFlowClinic && isFirstScreen;

  const initials = (user?.name ?? '')
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map(w => w[0].toUpperCase())
    .join('');

  const goToTab = (tab: 'Home' | 'Appointments' | 'Profile') => {
    if (tab !== 'Home' && !user) {
      setShowLoginModal(true);
      return;
    }
    (navigation as any).navigate('Main', { screen: tab });
  };

  const [tab, setTab] = useState<'Doctors' | 'Facilities' | 'Details'>('Doctors');
  // Clinic logo in the QR-flow header → back to the top of this page, Doctors tab.
  const desktopScrollRef = useRef<ScrollView>(null);
  const mobileScrollRef = useRef<ScrollView>(null);
  const goToClinicTop = useCallback(() => {
    setTab('Doctors');
    desktopScrollRef.current?.scrollTo({ y: 0, animated: true });
    mobileScrollRef.current?.scrollTo({ y: 0, animated: true });
  }, []);
  const [specialtiesExpanded, setSpecialtiesExpanded] = useState(false);
  const [clinic, setClinic] = useState<Clinic | null>(null);
  const [loading, setLoading] = useState(true);

  const [viewerIndex, setViewerIndex] = useState<number | null>(null);
  const loadedId = useRef<string | null>(null);

  // Load on open, and refresh silently each time the page comes back into focus
  // (e.g. back from a doctor / booking) so sessions and photos stay current.
  // The card data passed in params (name / specialty / location) shows meanwhile.
  useFocusEffect(
    useCallback(() => {
      let active = true;
      const firstLoad = loadedId.current !== id;
      if (firstLoad) {
        setClinic(null);
        setLoading(true);
      }
      getClinic(id)
        .then(res => {
          if (!active) return;
          setClinic(res.data);
          loadedId.current = id;
        })
        .catch(console.error)
        .finally(() => {
          if (active) setLoading(false);
        });
      return () => {
        active = false;
      };
    }, [id]),
  );

  const clinicImages = clinic?.images ?? [];
  // Cover = profile picture; the first clinic photo only when there is no profile picture
  const coverUri = clinic?.profilePicture || clinicImages[0]?.url;

  const displayClinic = clinic ?? {
    name: name ?? '',
    type: '',
    about: '',
    phoneNumber: '',
    websiteUrl: '',
    doctors: [],
    specialties: [],
    medicalSystem: null,
  };

  const distance = userLocation && clinic
    ? getDistance(userLocation.latitude, userLocation.longitude, clinic.latitude, clinic.longitude)
    : null;

  const callClinic = () => {
    const phone = clinic?.phoneNumber;
    if (phone) Linking.openURL(`tel:${phone}`);
    else Alert.alert('Not available', 'No phone number found for this clinic.');
  };

  const openMaps = () => {
    const lat = clinic?.latitude;
    const lng = clinic?.longitude;
    if (lat && lng) {
      Linking.openURL(`https://www.google.com/maps/search/?api=1&query=${lat},${lng}`);
    } else {
      const query = encodeURIComponent(location ?? '');
      if (query) Linking.openURL(`https://www.google.com/maps/search/?api=1&query=${query}`);
      else Alert.alert('Not available', 'No location found for this clinic.');
    }
  };

  // WhatsApp chat with the clinic's booking number, with a booking message ready to send
  const openWhatsApp = () => {
    let digits = (clinic?.phoneNumber ?? '').replace(/\D/g, '');
    if (digits.length === 11 && digits.startsWith('0')) digits = digits.slice(1);
    if (digits.length === 10) digits = `91${digits}`; // Indian numbers are stored without the country code
    if (digits.length < 11) {
      Alert.alert('Not available', 'No WhatsApp number found for this clinic.');
      return;
    }
    const text = encodeURIComponent(`Hi, I'd like to book an appointment at ${displayClinic.name || 'your clinic'}.`);
    Linking.openURL(`https://wa.me/${digits}?text=${text}`);
  };

  // Left column: image + clinic name/info + tabs + tab content.
  // On mobile these are laid out separately so the image can stay fixed
  // while the rest scrolls over it and the tabs stick to the top.
  const imageEl = (
    <View style={[styles.imageContainer, !isDesktop && styles.imageContainerMobile]}>
      {coverUri ? (
        <Image source={{ uri: coverUri }} style={styles.clinicImage} resizeMode="cover" />
      ) : (
        <View style={styles.imagePlaceholder}>
          <Image source={require('../assets/images/aptly-logo2.png')} style={styles.placeholderLogo} resizeMode="contain" />
        </View>
      )}
      {clinic?.isOpen24Hours === true && (
        <View style={styles.open24Pill}>
          <Text allowFontScaling={false} style={styles.open24Text}>24x7 Open</Text>
        </View>
      )}
      {clinicImages.length > 0 && (
        <ClinicPhotoStrip images={clinicImages} onPhotoPress={setViewerIndex} style={styles.photoStrip} />
      )}
    </View>
  );

  const infoEl = (
    <View style={styles.solidBg}>
      {/* Clinic title row */}
      <View style={styles.titleRow}>
        <View style={{ flex: 1 }}>
          <Text allowFontScaling={false} role="heading" aria-level={1} style={styles.clinicTitle}>{displayClinic.name}</Text>
          <Text allowFontScaling={false} style={styles.clinicType}>
            {displayClinic.medicalSystem?.name
              ? `${displayClinic.type ?? ''} • ${displayClinic.medicalSystem.name}`
              : displayClinic.type ?? ''}
          </Text>
          <View style={styles.locationRow}>
            <LocationIcon width={SIZE(12)} height={SIZE(12)} />
            <Text allowFontScaling={false} style={styles.locationText}>
              {clinic?.address ?? location}
              {distance ? (
                <Text allowFontScaling={false} style={styles.distanceText}>{'  '}{distance}</Text>
              ) : null}
            </Text>
          </View>
        </View>
        <ShareButton
          variant="icon"
          url={`${BASE_URL}/c/${id}`}
          title={`${displayClinic.name || 'Clinic'} – Book an appointment on Aptly`}
        />
      </View>

      {/* Specialties */}
      {displayClinic.specialties?.length > 0 && (
        <TouchableOpacity
          activeOpacity={0.8}
          onPress={() => setSpecialtiesExpanded(e => !e)}
          style={styles.specialtiesRow}
        >
          {specialtiesExpanded
            ? displayClinic.specialties.map((s: { id: string; name: string }) => (
                <View key={s.id} style={styles.specialtyChip}>
                  <Text allowFontScaling={false} style={styles.specialtyChipText}>{s.name}</Text>
                </View>
              ))
            : <>
                {displayClinic.specialties.slice(0, 3).map((s: { id: string; name: string }) => (
                  <View key={s.id} style={styles.specialtyChip}>
                    <Text allowFontScaling={false} style={styles.specialtyChipText} numberOfLines={1}>{s.name}</Text>
                  </View>
                ))}
                {displayClinic.specialties.length > 3 && (
                  <View style={[styles.specialtyChip, styles.specialtyChipMore]}>
                    <Text allowFontScaling={false} style={styles.specialtyChipText}>
                      +{displayClinic.specialties.length - 3}
                    </Text>
                  </View>
                )}
              </>
          }
        </TouchableOpacity>
      )}

      {/* Mobile action buttons */}
      {!isDesktop && (
        <View style={styles.mobileActions}>
          <TouchableOpacity style={styles.mobileActionBtn} activeOpacity={0.7} onPress={callClinic}>
            <PhoneIcon width={SIZE(20)} height={SIZE(20)} />
            <Text allowFontScaling={false} style={styles.mobileActionText}>Call</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.mobileActionBtn} activeOpacity={0.7} onPress={openMaps}>
            <MapIcon width={SIZE(20)} height={SIZE(20)} />
            <Text allowFontScaling={false} style={styles.mobileActionText}>Maps</Text>
          </TouchableOpacity>
          <TouchableOpacity style={styles.mobileActionBtn} activeOpacity={0.7} onPress={openWhatsApp} accessibilityLabel="WhatsApp the clinic">
            <WhatsAppIcon size={SIZE(20)} />
            <Text allowFontScaling={false} style={styles.mobileActionText}>WhatsApp</Text>
          </TouchableOpacity>
        </View>
      )}

    </View>
  );

  const tabsEl = (
    <View style={[styles.tabs, styles.solidBg]}>
      {(['Doctors', 'Facilities', 'Details'] as const).map(t => (
        <TouchableOpacity key={t} style={styles.tab} onPress={() => setTab(t)} activeOpacity={0.8}>
          <Text allowFontScaling={false} style={[styles.tabText, tab === t && styles.tabTextActive]}>{t}</Text>
          {tab === t && <View style={styles.tabUnderline} />}
        </TouchableOpacity>
      ))}
    </View>
  );

  const contentEl = (
    <View style={styles.solidBg}>
      {/* Tab content */}
      {loading && <ActivityIndicator style={{ marginTop: SIZE(24) }} color={colors.primary} />}

      {!loading && tab === 'Doctors' && (
        <View style={styles.tabContent}>
          {displayClinic.doctors.length === 0
            ? <Text allowFontScaling={false} style={styles.emptyText}>No doctors listed.</Text>
            : (
              <View style={styles.doctorGroups}>
                {groupDoctorsByDay(displayClinic.doctors).map(group => (
                  <View key={group.title}>
                    <Text allowFontScaling={false} style={styles.doctorGroupTitle}>{group.title}</Text>
                    <View style={twoColumnDoctors ? styles.doctorsGrid : styles.doctorsList}>
                      {group.doctors.map(doc => (
                        <DoctorCard
                          key={doc.id}
                          name={doc.name}
                          type={doc.specialties.map((s: { name: string }) => s.name).join(', ')}
                          experience={doc.yearsOfExperience ? `${doc.yearsOfExperience} years` : ''}
                          image={doc.profilePicture}
                          nextSchedule={doc.nextSchedule}
                          isOnLeave={doc.isOnLeave === true}
                          style={twoColumnDoctors ? styles.doctorGridItem : undefined}
                          onPress={() => navigation.navigate('DoctorDetail', { doctorId: doc.id })}
                          onBookPress={async () => {
                            const res = await getDoctor(doc.id);
                            navigation.navigate('BookAppointment', { doctor: res.data, clinicId: clinic?.id });
                          }}
                        />
                      ))}
                    </View>
                  </View>
                ))}
              </View>
            )
          }
        </View>
      )}

      {!loading && tab === 'Details' && (
        <View style={styles.tabContent}>
          {/* About */}
          {displayClinic.about ? (
            <>
              <Text allowFontScaling={false} style={styles.sectionTitle}>About the Clinic</Text>
              <Text allowFontScaling={false} style={styles.aboutText}>{displayClinic.about}</Text>
            </>
          ) : null}

          {/* Clinic Information grid */}
          <Text allowFontScaling={false} style={styles.sectionTitle}>Clinic Information</Text>
          <View style={styles.infoGrid}>
            <View style={styles.infoCell}>
              <Text allowFontScaling={false} style={styles.infoCellLabel}>Clinic Type</Text>
              <Text allowFontScaling={false} style={styles.infoCellValue}>{displayClinic.type || '—'}</Text>
            </View>
            <View style={styles.infoCell}>
              <Text allowFontScaling={false} style={styles.infoCellLabel}>System of Medicine</Text>
              <Text allowFontScaling={false} style={styles.infoCellValue}>{displayClinic.medicalSystem?.name || '—'}</Text>
            </View>
            <View style={styles.infoCell}>
              <Text allowFontScaling={false} style={styles.infoCellLabel}>Established</Text>
              <Text allowFontScaling={false} style={styles.infoCellValue}>
                {clinic?.createdAt ? new Date(clinic.createdAt).getFullYear() : '—'}
              </Text>
            </View>
            <View style={styles.infoCell}>
              <Text allowFontScaling={false} style={styles.infoCellLabel}>Doctors</Text>
              <Text allowFontScaling={false} style={styles.infoCellValue}>
                {displayClinic.doctors.length > 0 ? `${displayClinic.doctors.length}+` : '—'}
              </Text>
            </View>
          </View>

          {/* Before You Visit */}
          <View style={styles.beforeVisitCard}>
            <Text allowFontScaling={false} style={styles.beforeVisitTitle}>Before You Visit</Text>
            {BEFORE_YOU_VISIT.map((item, i) => (
              <View key={i} style={styles.beforeVisitRow}>
                <Text allowFontScaling={false} style={styles.checkmark}>✓</Text>
                <Text allowFontScaling={false} style={styles.beforeVisitText}>{item}</Text>
              </View>
            ))}
          </View>
        </View>
      )}

      {!loading && tab === 'Facilities' && (
        <View style={[styles.tabContent, styles.comingSoonContainer]}>
          <Text allowFontScaling={false} style={styles.comingSoonTitle}>Coming Soon</Text>
          <Text allowFontScaling={false} style={styles.comingSoonSubtitle}>
            Facilities information will be available here soon.
          </Text>
        </View>
      )}
    </View>
  );

  const leftColumn = (
    <View style={styles.leftColumn}>
      {imageEl}
      {infoEl}
      {tabsEl}
      {contentEl}
    </View>
  );

  // Right column: clinic info card
  const rightColumn = (
    <View style={styles.rightColumn}>
      <View style={styles.infoCard}>
        <Text allowFontScaling={false} style={styles.infoCardTitle}>Clinic info</Text>
        <View style={styles.infoCardLocationRow}>
          <LocationIcon width={SIZE(14)} height={SIZE(14)} />
          <Text allowFontScaling={false} style={styles.infoCardAddress} numberOfLines={2}>
            {clinic?.address ?? location}
          </Text>
          {distance ? (
            <Text allowFontScaling={false} style={styles.infoCardDistance}>{distance}</Text>
          ) : null}
        </View>

        <TouchableOpacity style={styles.infoActionBtn} activeOpacity={0.7} onPress={callClinic}>
          <PhoneIcon width={SIZE(18)} height={SIZE(18)} />
          <Text allowFontScaling={false} style={styles.infoActionText}>Call clinic</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.infoActionBtn} activeOpacity={0.7} onPress={openMaps}>
          <MapIcon width={SIZE(18)} height={SIZE(18)} />
          <Text allowFontScaling={false} style={styles.infoActionText}>Open in maps</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.infoActionBtn} activeOpacity={0.7} onPress={openWhatsApp} accessibilityLabel="WhatsApp the clinic">
          <WhatsAppIcon size={SIZE(18)} />
          <Text allowFontScaling={false} style={styles.infoActionText}>WhatsApp</Text>
        </TouchableOpacity>
      </View>
    </View>
  );

  // Compute SEO data once clinic is loaded
  const clinicCity = clinic?.district ?? clinic?.state ?? '';
  const clinicLocation = [clinic?.address, clinicCity].filter(Boolean).join(', ');
  const pageMeta = clinicPageMeta(displayClinic.name || name || 'Clinic', clinicLocation || location, {
    system: clinic?.medicalSystem?.name,
    specialties: clinic?.specialties?.map((s: { name: string }) => s.name),
  });
  const clinicSchema = clinic
    ? buildClinicSchema({
        id: clinic.id ?? id,
        name: clinic.name,
        address: clinic.address,
        city: clinic.district,
        state: clinic.state,
        phone: clinic.phoneNumber,
        website: clinic.websiteUrl,
        latitude: clinic.latitude,
        longitude: clinic.longitude,
        image: clinic.profilePicture,
        specialties: clinic.specialties?.map((s: { name: string }) => s.name) ?? [],
      })
    : null;
  const breadcrumb = buildBreadcrumbSchema([
    { name: 'Home', url: BASE_URL },
    { name: 'Clinics', url: `${BASE_URL}/Clinics` },
    { name: displayClinic.name || name || 'Clinic', url: `${BASE_URL}/c/${id}` },
  ]);

  return (
    <SafeAreaView style={styles.container}>
      <FocusedHelmet>
        <title>{pageMeta.title}</title>
        <meta name="description" content={pageMeta.description} />
        <meta property="og:title" content={pageMeta.title} />
        <meta property="og:description" content={pageMeta.description} />
        {/* Clinic photo (or first gallery photo), resized, as the share preview instead of the Aptly icon */}
        {ogImageUrl(coverUri) && <meta property="og:image" content={ogImageUrl(coverUri)} />}
        {ogImageUrl(coverUri) && <meta property="og:image:alt" content={displayClinic.name} />}
        {ogImageUrl(coverUri) && <meta name="twitter:image" content={ogImageUrl(coverUri)} />}
        <link rel="canonical" href={`${BASE_URL}/c/${id}`} />
        {/* iOS Safari smart banner: opens the app on this clinic when installed */}
        <meta name="apple-itunes-app" content={`app-id=6798915670, app-argument=${BASE_URL}/c/${id}`} />
        <script type="application/ld+json">{schemaToString(breadcrumb)}</script>
        {clinicSchema && (
          <script type="application/ld+json">{schemaToString(clinicSchema)}</script>
        )}
      </FocusedHelmet>
      <StatusBar barStyle="dark-content" backgroundColor={colors.white} />

      <AppPromoBanner appPath={`/c/${id}`} />
      {/* Header — full width */}
      <View style={[styles.webHeader, !isDesktop && styles.webHeaderMobile]}>
          <View style={[styles.webHeaderSide, !isDesktop && styles.webSideMobile]}>
            {/* Opened from the clinic's QR / link: the clinic's own logo instead of Back
                (nothing at all when the clinic has no logo). Tapping it returns to the top
                of this clinic page, which is "home" in the QR flow. */}
            {qrLocked && Platform.OS === 'web' && clinic?.logo?.thumbnailUrl && (
              <ClinicHeaderLogo
                logo={clinic.logo}
                name={displayClinic.name}
                height={isDesktop ? 44 : 36}
                maxWidth={isDesktop ? 200 : 140}
                onPress={goToClinicTop}
              />
            )}
            {!qrLocked && (
              <TouchableOpacity onPress={() => goBackOrHome(navigation)} style={styles.backBtn} activeOpacity={0.7} accessibilityLabel="Back">
                <BackArrow width={SIZE(22)} height={SIZE(22)} />
              </TouchableOpacity>
            )}
          </View>
          <View style={[styles.webNav, !isDesktop && styles.webNavMobile]}>
            {/* QR / link landing: only Appointments (back from there returns to this clinic) */}
            {(qrLocked ? (['Appointments'] as const) : (['Home', 'Appointments'] as const)).map(t => (
              <TouchableOpacity key={t} activeOpacity={0.7} style={[styles.webNavItem, !isDesktop && styles.webNavItemMobile]} onPress={() => goToTab(t)}>
                <Text allowFontScaling={false} style={[styles.webNavText, !isDesktop && styles.webNavTextMobile]}>{t}</Text>
              </TouchableOpacity>
            ))}
          </View>
          <View style={[styles.webHeaderSide, styles.webHeaderRight, !isDesktop && styles.webHeaderRightMobile]}>
            <TouchableOpacity style={[styles.bellBtn, !isDesktop && styles.headerBtnMobile]} activeOpacity={0.7} accessibilityLabel="Notifications">
              <NotificationIcon width={SIZE(22)} height={SIZE(22)} />
            </TouchableOpacity>
            <ProfileDropdown
              buttonStyle={[styles.avatarBtn, !user && styles.guestBtn, !isDesktop && styles.avatarBtnMobile]}
              onLogin={() => setShowLoginModal(true)}
            >
              {user ? (
                <Text allowFontScaling={false} style={styles.avatarText}>{initials || 'U'}</Text>
              ) : (
                <Image source={require('../assets/images/user-profile.png')} style={[styles.guestAvatar, !isDesktop && styles.guestAvatarMobile]} />
              )}
            </ProfileDropdown>
          </View>
      </View>
      <View style={styles.headerDivider} />
      <LoginModal visible={showLoginModal} onClose={() => setShowLoginModal(false)} />
      <PhotoViewer images={clinicImages} index={viewerIndex} onClose={() => setViewerIndex(null)} />

      {isDesktop ? (
        <ScrollView
          ref={desktopScrollRef}
          contentContainerStyle={[styles.scrollContent, styles.scrollContentDesktop]}
          showsVerticalScrollIndicator={false}
        >
          <View style={[styles.pageLayout, styles.pageLayoutDesktop]}>
            {leftColumn}
            {rightColumn}
          </View>
        </ScrollView>
      ) : (
        <View style={styles.mobileBody}>
          {/* Image stays put; the sheet below scrolls over it */}
          <View style={styles.fixedImage}>{imageEl}</View>
          <ScrollView
            ref={mobileScrollRef}
            stickyHeaderIndices={[2]}
            contentContainerStyle={styles.scrollContent}
            showsVerticalScrollIndicator={false}
          >
            <View style={styles.imageSpacer} />
            {infoEl}
            {tabsEl}
            {contentEl}
          </ScrollView>
        </View>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.white },

  // Header
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: SIZE(18),
    paddingVertical: SIZE(12),
    gap: SIZE(10),
  },
  backBtn: { width: SIZE(32) },
  headerTitle: {
    fontFamily: 'Manrope-SemiBold',
    fontSize: SIZE(16),
    color: colors.textPrimary,
    flex: 1,
  },
  headerDivider: { height: 1, backgroundColor: colors.border },

  // Desktop header: back, Home / Appointments, bell + profile
  webHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    ...headerSidePadding(24),
    paddingVertical: 12,
  },
  webHeaderMobile: { paddingHorizontal: 12, paddingVertical: 8 },
  webNavItemMobile: { paddingHorizontal: 0 },
  webNavTextMobile: { fontSize: 14, color: colors.textSubdued },
  webHeaderRightMobile: { flexGrow: 0, flexShrink: 0, flexBasis: 'auto', gap: 6 },
  webSideMobile: { flexGrow: 0, flexShrink: 0, flexBasis: 'auto' },
  webNavMobile: { flex: 1, justifyContent: 'center', gap: 20 },
  headerBtnMobile: { width: 40, height: 40 },
  avatarBtnMobile: { width: 40, height: 40, borderRadius: 20 },
  webHeaderSide: { flex: 1, flexDirection: 'row', alignItems: 'center' },
  webHeaderRight: { justifyContent: 'flex-end', gap: 12 },
  webNav: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  webNavItem: { paddingHorizontal: 14, paddingVertical: 8 },
  webNavText: {
    fontFamily: 'Manrope-Medium',
    fontSize: 15,
    color: colors.textSubdued,
  },
  bellBtn: {
    width: 44,
    height: 44,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.white,
  },
  avatarBtn: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.primaryLight,
  },
  avatarText: {
    fontFamily: 'Manrope-SemiBold',
    fontSize: 15,
    color: colors.primary,
  },
  guestBtn: { backgroundColor: 'transparent' },
  guestAvatar: { width: 34, height: 34, borderRadius: 17 },
  guestAvatarMobile: { width: 30, height: 30, borderRadius: 15 },

  // Scroll
  scrollContent: {
    paddingBottom: SIZE(40),
  },
  scrollContentDesktop: {
    alignItems: 'center',
  },
  pageLayout: {
    width: '100%',
  },
  pageLayoutDesktop: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: SIZE(24),
    maxWidth: 1240,
    paddingHorizontal: SIZE(24),
    paddingTop: SIZE(24),
  },

  // Left column
  leftColumn: {
    flex: 1,
    minWidth: 0,
  },

  // Image
  photoStrip: {
    position: 'absolute',
    right: SIZE(12),
    bottom: SIZE(12),
  },
  open24Pill: {
    position: 'absolute',
    left: SIZE(12),
    bottom: SIZE(12),
    backgroundColor: colors.white,
    borderRadius: SIZE(20),
    paddingHorizontal: SIZE(10),
    paddingVertical: SIZE(4),
  },
  open24Text: {
    fontFamily: 'Manrope-SemiBold',
    fontSize: SIZE(12),
    color: colors.successText,
  },
  imageContainer: {
    marginHorizontal: SIZE(18),
    marginTop: SIZE(16),
    borderRadius: SIZE(16),
    overflow: 'hidden',
    height: 340,
    backgroundColor: colors.backgroundLight,
  },
  mobileBody: { flex: 1 },
  fixedImage: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
  },
  imageSpacer: { height: SIZE(290) },
  solidBg: { backgroundColor: colors.white },
  imageContainerMobile: {
    marginHorizontal: 0,
    marginTop: 0,
    borderRadius: 0,
    height: SIZE(290),
  },
  clinicImage: {
    width: '100%',
    height: '100%',
  },
  imagePlaceholder: {
    width: '100%',
    height: '100%',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.backgroundLight,
  },
  placeholderLogo: {
    width: SIZE(80),
    height: SIZE(80),
    opacity: 0.3,
  },

  // Clinic title
  titleRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    paddingHorizontal: SIZE(18),
    paddingTop: SIZE(16),
    paddingBottom: SIZE(8),
    gap: SIZE(8),
  },
  clinicTitle: {
    fontFamily: 'Manrope-Bold',
    fontSize: SIZE(20),
    color: colors.textPrimary,
    marginBottom: SIZE(4),
  },
  clinicType: {
    fontFamily: 'Manrope-Regular',
    fontSize: SIZE(13),
    color: colors.textSecondary,
    marginBottom: SIZE(8),
  },
  locationRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SIZE(4),
  },
  locationText: {
    fontFamily: 'Manrope-Regular',
    fontSize: SIZE(12),
    color: colors.textSecondary,
  },
  distanceText: {
    fontFamily: 'Manrope-SemiBold',
    fontSize: SIZE(12),
    color: colors.primary,
  },

  // Specialties
  specialtiesRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: SIZE(8),
    paddingHorizontal: SIZE(18),
    paddingTop: SIZE(12),
  },
  specialtyChip: {
    backgroundColor: colors.specialtyChipBg,
    borderRadius: SIZE(20),
    paddingHorizontal: SIZE(12),
    paddingVertical: SIZE(5),
  },
  specialtyChipMore: {
    backgroundColor: colors.specialtyChipBg,
  },
  specialtyChipText: {
    fontFamily: 'Manrope-Medium',
    fontSize: SIZE(12),
    color: colors.specialtyChipText,
  },

  // Tabs
  tabs: {
    flexDirection: 'row',
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    paddingHorizontal: SIZE(18),
    paddingTop: SIZE(8),
    gap: SIZE(20),
  },
  tab: {},
  tabText: {
    fontFamily: 'Manrope-Medium',
    fontSize: SIZE(14),
    color: colors.textSecondary,
    paddingBottom: SIZE(10),
  },
  tabTextActive: {
    fontFamily: 'Manrope-SemiBold',
    color: colors.textPrimary,
  },
  tabUnderline: {
    height: SIZE(3),
    backgroundColor: colors.accent,
    borderRadius: SIZE(2),
    marginTop: -SIZE(3),
    marginBottom: -1,
  },

  // Tab content
  tabContent: {
    paddingHorizontal: SIZE(18),
    paddingTop: SIZE(20),
    gap: SIZE(16),
  },
  emptyText: {
    fontFamily: 'Manrope-Regular',
    fontSize: SIZE(13),
    color: colors.textSecondary,
  },

  // Doctors layout
  doctorGroups: { gap: 24 },
  doctorGroupTitle: {
    fontFamily: 'Manrope-SemiBold',
    fontSize: SIZE(15),
    color: colors.textPrimary,
    marginBottom: 12,
  },
  doctorsList: {
    gap: SIZE(16),
  },
  doctorsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: SIZE(16),
  },
  doctorGridItem: {
    // Each card takes roughly half the available width minus the gap
    flexBasis: '47%',
    flexGrow: 1,
    maxWidth: '49%',
  },

  // Details tab
  sectionTitle: {
    fontFamily: 'Manrope-SemiBold',
    fontSize: SIZE(15),
    color: colors.textPrimary,
    marginBottom: SIZE(4),
  },
  aboutText: {
    fontFamily: 'Manrope-Regular',
    fontSize: SIZE(13),
    color: colors.textSecondary,
    lineHeight: SIZE(20),
  },
  infoGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: SIZE(12),
    overflow: 'hidden',
  },
  infoCell: {
    width: '50%',
    padding: SIZE(14),
    borderBottomWidth: 1,
    borderBottomColor: colors.border,
    borderRightWidth: 1,
    borderRightColor: colors.border,
  },
  infoCellLabel: {
    fontFamily: 'Manrope-Regular',
    fontSize: SIZE(11),
    color: colors.textSecondary,
    marginBottom: SIZE(4),
  },
  infoCellValue: {
    fontFamily: 'Manrope-SemiBold',
    fontSize: SIZE(14),
    color: colors.textPrimary,
  },

  // Before You Visit
  beforeVisitCard: {
    backgroundColor: '#FFF8F0',
    borderRadius: SIZE(12),
    padding: SIZE(16),
    gap: SIZE(8),
  },
  beforeVisitTitle: {
    fontFamily: 'Manrope-SemiBold',
    fontSize: SIZE(15),
    color: '#92400E',
    marginBottom: SIZE(4),
  },
  beforeVisitRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: SIZE(8),
  },
  checkmark: {
    fontSize: SIZE(13),
    color: '#92400E',
    marginTop: SIZE(1),
  },
  beforeVisitText: {
    fontFamily: 'Manrope-Regular',
    fontSize: SIZE(13),
    color: '#92400E',
    flex: 1,
    lineHeight: SIZE(20),
  },

  // Coming soon
  comingSoonContainer: {
    alignItems: 'center',
    paddingTop: SIZE(40),
  },
  comingSoonTitle: {
    fontFamily: 'Manrope-Bold',
    fontSize: SIZE(15),
    color: colors.textPrimary,
    opacity: 0.6,
    marginBottom: SIZE(6),
  },
  comingSoonSubtitle: {
    fontFamily: 'Manrope-Regular',
    fontSize: SIZE(12),
    color: colors.textSecondary,
    textAlign: 'center',
    lineHeight: SIZE(18),
  },

  // Mobile action buttons
  mobileActions: {
    flexDirection: 'row',
    gap: SIZE(8),
    paddingHorizontal: SIZE(18),
    paddingTop: SIZE(16),
    paddingBottom: SIZE(4),
  },
  mobileActionBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: SIZE(6),
    paddingVertical: SIZE(12),
    borderRadius: SIZE(12),
    backgroundColor: colors.primaryLight,
  },
  mobileActionText: {
    fontFamily: 'Manrope-Medium',
    fontSize: SIZE(13),
    color: colors.primary,
  },

  // Right column (desktop)
  rightColumn: {
    width: SIZE(280),
    flexShrink: 0,
    // stays in view while the left column scrolls
    position: 'sticky' as any,
    top: 24,
  },
  infoCard: {
    borderRadius: SIZE(16),
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.white,
    padding: SIZE(20),
    gap: SIZE(12),
  },
  infoCardTitle: {
    fontFamily: 'Manrope-Bold',
    fontSize: SIZE(16),
    color: colors.textPrimary,
    marginBottom: SIZE(4),
  },
  infoCardLocationRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: SIZE(6),
    marginBottom: SIZE(4),
  },
  infoCardAddress: {
    fontFamily: 'Manrope-Regular',
    fontSize: SIZE(12),
    color: colors.textSecondary,
    flex: 1,
  },
  infoCardDistance: {
    fontFamily: 'Manrope-SemiBold',
    fontSize: SIZE(12),
    color: colors.primary,
    flexShrink: 0,
  },
  infoActionBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: SIZE(8),
    paddingVertical: SIZE(11),
    borderRadius: SIZE(10),
    backgroundColor: colors.primaryLight,
  },
  infoActionText: {
    fontFamily: 'Manrope-Medium',
    fontSize: SIZE(14),
    color: colors.primary,
  },
});
