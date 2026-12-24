import React, { useEffect, useState } from 'react';
import { goBackOrHome } from '../utils/goBack';
import { View, Text, StyleSheet, TouchableOpacity, FlatList, StatusBar, ActivityIndicator } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { NativeStackScreenProps } from '@react-navigation/native-stack';
import { RootStackParamList } from '../navigations/Navigation';
import colors from '../themes/colors';
import { SIZE } from '../themes/sizes';
import { headerSidePadding, sideMargin } from '../utils/layout';
import BackArrow from '../assets/icons/back-arrows.svg';
import SearchIcon from '../assets/icons/search-icon.svg';
import LocationIcon from '../assets/icons/location-black-icon.svg';
import ClinicCard from '../components/ClinicCard';
import DoctorCard from '../components/DoctorCard';
import FilterModal from '../components/FilterModal';
import { useLocation } from '../context/LocationContext';
import DistancePicker from '../components/DistancePicker';
import { getClinics, getDoctors, Clinic, Doctor } from '../services/api';
import LocationSlashIcon from '../assets/icons/location-slash-icon.svg';
import PrimaryButton from '../components/PrimaryButton';
import { getDistance } from '../utils/getDistance';
import { useMetadata } from '../context/MetadataContext';
import { toListFilters } from '../utils/listFilters';
import { getDoctorCardProps } from '../utils/schedule';

type Props = NativeStackScreenProps<RootStackParamList, 'SearchResult'>;

const DOCTOR_TITLES = ['doctors'];
const EMPTY_FILTERS = { specialties: [], availability: [], type: [] } as Record<string, string[]>;

export default function SearchResultScreen({ navigation, route }: Props) {
  const { title, latitude, longitude, radius, initialFilters } = route.params;
  const isDoctor = DOCTOR_TITLES.includes(title.toLowerCase());
  const { location, distance, setDistance } = useLocation();
  const { specialties: allSpecialties, medicalSystems } = useMetadata();
  const [clinics, setClinics] = useState<Clinic[]>([]);
  const [doctors, setDoctors] = useState<Doctor[]>([]);
  const [loading, setLoading] = useState(true);
  const [appliedFilters, setAppliedFilters] = useState<Record<string, string[]>>(initialFilters ?? EMPTY_FILTERS);

  // Changes only when the params actually sent change (not when metadata arrays reload)
  const listKey = JSON.stringify(toListFilters(appliedFilters, allSpecialties, medicalSystems));

  useEffect(() => {
    if (!location) { setLoading(false); setClinics([]); setDoctors([]); return; }
    let cancelled = false;
    setLoading(true);
    const filters = {
      ...toListFilters(appliedFilters, allSpecialties, medicalSystems),
      latitude: location.latitude, longitude: location.longitude, radius: distance,
    };
    const fetch = isDoctor
      ? getDoctors(1, 20, filters).then(res => { if (!cancelled) setDoctors(res.data); })
      : getClinics(1, 20, filters).then(res => { if (!cancelled) setClinics(res.data); });
    fetch.catch(() => { }).finally(() => { if (!cancelled) setLoading(false); });
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [location, distance, listKey]);

  const renderDoctorCard = (item: Doctor) => {
    const card = getDoctorCardProps(item, location);
    return (
      <DoctorCard
        name={item.name}
        type={item.specialties[0]?.name ?? ''}
        hospital={card.hospital}
        clinicType={card.clinic?.type ?? ''}
        experience={`${item.yearsOfExperience} yrs exp`}
        image={item.profilePicture}
        nextSchedule={card.nextSchedule}
        todayEndedSession={card.todayEndedSession}
        isOnLeave={card.isOnLeave}
        distance={card.distance}
        onPress={() => navigation.navigate('DoctorDetail', { doctorId: item.id })}
        onBookPress={() => navigation.navigate('BookAppointment', { doctor: item, clinicId: card.clinicId })}
      />
    );
  };

  return (
    <SafeAreaView style={styles.container}>
      <StatusBar barStyle="dark-content" backgroundColor={colors.white} />
      <View style={styles.header}>
        <TouchableOpacity onPress={() => goBackOrHome(navigation)} style={styles.backBtn} activeOpacity={0.7}>
          <BackArrow width={SIZE(22)} height={SIZE(22)} />
        </TouchableOpacity>
        <Text allowFontScaling={false} style={styles.title}>{isDoctor ? title : 'Clinics'}</Text>
        <TouchableOpacity style={styles.backBtn} activeOpacity={0.7} onPress={() => navigation.navigate('Search' as never)}>
          <SearchIcon width={SIZE(22)} height={SIZE(22)} />
        </TouchableOpacity>
      </View>

      <TouchableOpacity style={styles.locationBox} activeOpacity={0.8} onPress={() => navigation.navigate('LocationSearch' as never)}>
        <View style={styles.locationIconContainer}>
          <LocationIcon width={SIZE(20)} height={SIZE(20)} />
        </View>
        <Text allowFontScaling={false} style={styles.locationInput} numberOfLines={1}>{location ? location.mainText : 'Select location'}</Text>
        <DistancePicker value={distance} onChange={setDistance} />
      </TouchableOpacity>

      <View style={styles.filterRow}>
        <FilterModal applied={appliedFilters} onApply={setAppliedFilters} />
      </View>

      {loading ? (
        <ActivityIndicator style={{ marginTop: SIZE(40) }} color={colors.primary} />
      ) : (
        <FlatList
          data={isDoctor ? doctors : clinics}
          keyExtractor={item => item.id}
          contentContainerStyle={styles.list}
          showsVerticalScrollIndicator={false}
          renderItem={({ item }) => isDoctor ? (
            renderDoctorCard(item as Doctor)
          ) : (
            <ClinicCard
              name={(item as Clinic).name}
              subType={(item as Clinic).specialties[0]?.name ?? (item as Clinic).type}
              location={`${(item as Clinic).district}, ${(item as Clinic).state}`}
              image={(item as Clinic).profilePicture}
              open24Hours={(item as Clinic).isOpen24Hours === true}
              distance={location ? getDistance(location.latitude, location.longitude, (item as Clinic).latitude, (item as Clinic).longitude) : undefined}
              onPress={() => navigation.navigate('HospitalDetail', { id: (item as Clinic).id, name: (item as Clinic).name, specialty: (item as Clinic).specialties[0]?.name ?? '', location: (item as Clinic).address })}
              style={{ marginHorizontal: 0 }}
            />
          )}
          ListEmptyComponent={
            <View style={styles.emptyContainer}>
              <LocationSlashIcon width={SIZE(81)} height={SIZE(81)} />
              <Text allowFontScaling={false} style={styles.emptyTitle}>No {isDoctor ? 'doctors' : 'clinics'} available here</Text>
              <Text allowFontScaling={false} style={styles.emptyMessage}>We couldn't find any {isDoctor ? 'doctors' : 'clinics'} in this area right now. Try changing your location or adjusting filters.</Text>
              <View style={{ width: '100%', paddingHorizontal: SIZE(16), marginTop: SIZE(8) }}>
                <PrimaryButton label="Use another location" onPress={() => navigation.navigate('LocationSearch' as never)} />
              </View>
            </View>
          }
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
  backBtn: { width: SIZE(32) },
  title: { fontFamily: 'Manrope-SemiBold', fontSize: SIZE(18), color: colors.textPrimary },
  locationBox: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
    paddingHorizontal: SIZE(14),
    paddingVertical: SIZE(8),
    ...sideMargin(16),
    marginVertical: SIZE(8),
    backgroundColor: colors.white,
  },
  locationInput: { flex: 1, fontFamily: 'Manrope-Medium', fontSize: SIZE(16), color: colors.textPrimary, marginLeft: SIZE(10) },
  locationIconContainer: {
    paddingVertical: SIZE(8), paddingRight: SIZE(12),
    borderRightWidth: 1, borderRightColor: colors.border,
    alignItems: 'center', justifyContent: 'center',
  },
  distanceText: { fontFamily: 'Manrope-SemiBold', fontSize: SIZE(13), color: colors.primary, paddingLeft: SIZE(8) },
  filterRow: { ...headerSidePadding(16), marginBottom: SIZE(12) },
  list: { ...headerSidePadding(16), gap: SIZE(12), paddingBottom: SIZE(24) },
  emptyText: { fontFamily: 'Manrope-Regular', fontSize: SIZE(14), color: colors.textMuted, textAlign: 'center', marginTop: SIZE(40) },
  emptyContainer: { alignItems: 'center', paddingHorizontal: SIZE(32), paddingVertical: SIZE(32), gap: SIZE(10) },
  emptyTitle: { fontFamily: 'Manrope-SemiBold', fontSize: SIZE(16), color: '#1C1E22', marginTop: SIZE(8) },
  emptyMessage: { fontFamily: 'Manrope-Regular', fontSize: SIZE(11), color: colors.textSecondary, textAlign: 'center', lineHeight: SIZE(20) },
});
