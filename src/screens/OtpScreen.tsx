import React, { useEffect, useRef, useState } from 'react';
import { goBackOrHome } from '../utils/goBack';
import {
  View,
  Text,
  TextInput,
  StyleSheet,
  StatusBar,
  TouchableOpacity,
  Alert,
  TouchableWithoutFeedback,
  Keyboard,
  useWindowDimensions,
  Platform,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation, useRoute, RouteProp, StackActions } from '@react-navigation/native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import PrimaryButton from '../components/PrimaryButton';
import { useLocation } from '../context/LocationContext';
import ArrowRightWhite from '../assets/icons/arrow-right-white.svg';
import ArrowRight from '../assets/icons/arrow-right-grey.svg';
import BackArrow from '../assets/icons/back-arrows.svg';
import colors from '../themes/colors';
import { SIZE } from '../themes/sizes';
import { RootStackParamList } from '../navigations/Navigation';
import { verifyOtp, sendOtp, isBypassPhone } from '../services/api';

import { useAuth } from '../context/AuthContext';
import { clearLoginReturn, consumeLoginReturn } from '../utils/loginReturn';

const OTP_LENGTH = 4;

export default function OtpScreen() {
  const route = useRoute<RouteProp<RootStackParamList, 'Otp'>>();
  const { phone, code } = route.params;
  const { setUser } = useAuth();
  const { initLocation } = useLocation();

  const [otp, setOtp] = useState<string[]>(['', '', '', '']);
  const [loading, setLoading] = useState(false);
  const [timer, setTimer] = useState(60);
  const [focusedIndex, setFocusedIndex] = useState<number | null>(null);
  const [keyboardHeight, setKeyboardHeight] = useState(0);
  const { height: screenHeight, width: screenWidth } = useWindowDimensions();
  // On wide web screens this screen is shown as a centred modal card
  const isModal = Platform.OS === 'web' && screenWidth >= 768;
  const inputs = useRef<(TextInput | null)[]>([]);
  const navigation = useNavigation();

  // Backdrop tap closes the whole login flow (OTP + phone) when both are stacked
  const closeFlow = () => {
    const state = navigation.getState();
    if (state && state.index >= 2) {
      navigation.dispatch(StackActions.pop(2));
    } else {
      goBackOrHome(navigation, 'PhoneNumber');
    }
  };

  useEffect(() => {
    const showSub = Keyboard.addListener('keyboardDidShow', e => {
      setKeyboardHeight(e.endCoordinates.height);
    });
    const hideSub = Keyboard.addListener('keyboardDidHide', () => {
      setKeyboardHeight(0);
    });
    return () => {
      showSub.remove();
      hideSub.remove();
    };
  }, []);

  useEffect(() => {
    if (timer === 0) return;
    const id = setTimeout(() => setTimer(t => t - 1), 1000);
    return () => clearTimeout(id);
  }, [timer]);

  useEffect(() => {
    if (isBypassPhone(phone) && code) {
      setOtp(String(code).split(''));
    }
  }, [code]);

  const handleResend = async () => {
    try {
      const res = await sendOtp(`${phone}`);
      setTimer(60);
      if (isBypassPhone(phone) && res.data?.code) {
        setOtp(String(res.data.code).split(''));
      } else {
        setOtp(['', '', '', '']);
      }
    } catch (err: any) {
      Alert.alert('Error', err?.message || 'Failed to resend OTP');
    }
  };

  const handleChange = (text: string, index: number) => {
    const digits = text.replace(/[^0-9]/g, '');
    // Handle autofill paste — full OTP pasted at once (iOS QuickType / Android suggestion)
    if (digits.length > 1) {
      const split = digits.slice(0, OTP_LENGTH).split('');
      const newOtp = [...otp];
      split.forEach((d, i) => { newOtp[i] = d; });
      setOtp(newOtp);
      const lastIndex = Math.min(split.length - 1, OTP_LENGTH - 1);
      inputs.current[lastIndex]?.focus();
      return;
    }

    const newOtp = [...otp];
    newOtp[index] = digits;
    setOtp(newOtp);
    if (digits && index < OTP_LENGTH - 1) inputs.current[index + 1]?.focus();
  };

  const handleKeyPress = (e: any, index: number) => {
    if (e.nativeEvent.key === 'Backspace' && !otp[index] && index > 0) {
      inputs.current[index - 1]?.focus();
    }
  };

  const handleVerify = async () => {
    try {
      setLoading(true);
      const res = await verifyOtp(`${phone}`, otp.join(''));
      const { accessToken, refreshToken, user, patient } = res.data;
      await AsyncStorage.multiSet([
        ['accessToken', accessToken],
        ['refreshToken', refreshToken],
        ['userId', user.id],
        ['phoneNumber', user.phoneNumber],
        ['email', user.emailAddress ?? ''],
        ['name', user.name ?? ''],
        ['patientId', patient?.id ?? ''],
        ['gender', patient?.gender ?? ''],
        ['dateOfBirth', patient?.dateOfBirth ?? ''],
      ]);
      setUser({
        userId: user.id,
        patientId: patient?.id ?? '',
        name: user.name ?? '',
        phoneNumber: user.phoneNumber,
        email: user.emailAddress ?? '',
        accessToken,
        refreshToken,
        gender: patient?.gender ?? '',
        dateOfBirth: patient?.dateOfBirth ?? '',
      });
      initLocation();
      if (!user.name) {
        // New user: create the profile first. The saved return spot is kept,
        // CreateProfile sends them back there.
        navigation.reset({ index: 0, routes: [{ name: 'CreateProfile' as never }] });
        return;
      }
      // Login was opened on top of the screen the user was on (booking page,
      // clinic, Profile …): pop back to it so its state (e.g. picked date) is kept.
      const routes = navigation.getState()?.routes ?? [];
      const phoneIdx = routes.findIndex(r => r.name === 'PhoneNumber');
      if (phoneIdx > 0) {
        clearLoginReturn();
        navigation.dispatch(StackActions.pop(routes.length - phoneIdx));
        return;
      }
      // Login is the root (e.g. page refreshed during login): restore the saved spot
      navigation.reset(consumeLoginReturn() as never);
    } catch (err: any) {
      Alert.alert('Error', err?.message || 'Verification failed');
    } finally {
      setLoading(false);
    }
  };

  const isFilled = otp.every(d => d !== '');

  return (
    <TouchableWithoutFeedback onPress={Platform.OS !== 'web' ? Keyboard.dismiss : undefined} accessible={false}>
    <View style={isModal ? styles.backdrop : styles.fill}>
    {isModal && (
      <TouchableOpacity
        style={StyleSheet.absoluteFill}
        activeOpacity={1}
        onPress={closeFlow}
        accessibilityLabel="Close"
      />
    )}
    <SafeAreaView
      style={[
        styles.container,
        isModal ? styles.modalCard : { height: screenHeight - keyboardHeight },
      ]}>
      <StatusBar backgroundColor={colors.textPrimary} barStyle="dark-content" />
      <View style={[styles.content, isModal && styles.contentModal]}>
        <TouchableOpacity
          onPress={() => goBackOrHome(navigation, 'PhoneNumber')}
          style={[styles.backButton, keyboardHeight > 0 && styles.backButtonCompact, isModal && styles.backButtonModal]}
        >
          <BackArrow width={SIZE(24)} height={SIZE(24)} />
        </TouchableOpacity>
        <Text allowFontScaling={false} style={[styles.title, isModal && styles.titleModal]}>
          Verification Code
        </Text>
        <Text allowFontScaling={false} style={[styles.subtitle, isModal && styles.subtitleModal]}>
          {"We've sent an sms with a verification code to "}
          <Text allowFontScaling={false} style={styles.phone}>
            +91 {phone}
          </Text>
          {' to proceed'}
        </Text>

        <View style={[styles.otpRow, isModal && styles.otpRowModal]}>
          {otp.map((digit, index) => (
            <TextInput
              allowFontScaling={false}
              key={index}
              ref={ref => (inputs.current[index] = ref)}
              style={[styles.otpBox, isModal && styles.otpBoxModal, digit ? styles.otpBoxFilled : null, focusedIndex === index && styles.otpBoxFilled]}
              onFocus={() => setFocusedIndex(index)}
              onBlur={() => setFocusedIndex(null)}
              value={digit}
              onChangeText={text => handleChange(text, index)}
              onKeyPress={e => handleKeyPress(e, index)}
              placeholder="0"
              placeholderTextColor={colors.border}
              maxLength={OTP_LENGTH}
              keyboardType="number-pad"
              textAlign="center"
              textContentType="oneTimeCode"
            />
          ))}
        </View>

        <PrimaryButton
          label="Verify"
          onPress={handleVerify}
          disabled={!isFilled || loading}
          loading={loading}
          icon={
            !isFilled ? (
              <ArrowRight width={SIZE(18)} height={SIZE(18)} />
            ) : (
              <ArrowRightWhite width={SIZE(18)} height={SIZE(18)} />
            )
          }
        />
        <Text allowFontScaling={false} style={styles.resend}>
          Didn't receive code?{' '}
          <Text
            allowFontScaling={false}
            style={[styles.resendLink, timer > 0 && styles.resendDisabled]}
            onPress={timer === 0 ? handleResend : undefined}
          >
            {timer > 0 ? `Resend in ${timer}s` : 'Resend'}
          </Text>
        </Text>
      </View>
    </SafeAreaView>
    </View>
    </TouchableWithoutFeedback>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  backdrop: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
    backgroundColor: 'rgba(17,24,39,0.45)',
  },
  modalCard: {
    flexGrow: 0,
    flexShrink: 0,
    flexBasis: 'auto',
    width: '100%',
    maxWidth: 460,
    borderRadius: 24,
    paddingHorizontal: 32,
    paddingTop: 20,
    paddingBottom: 36,
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOpacity: 0.12,
    shadowRadius: 40,
    shadowOffset: { width: 0, height: 16 },
  },
  contentModal: { flex: 0, flexGrow: 0, paddingHorizontal: 0 },
  backButtonModal: { marginTop: 0, marginBottom: 20 },
  titleModal: { fontSize: 26, marginRight: 0, marginBottom: 8 },
  subtitleModal: { fontSize: 14, marginRight: 0, width: '100%', lineHeight: 22, marginBottom: 28 },
  otpRowModal: { marginBottom: 24 },
  otpBoxModal: { width: 56, height: 56, fontSize: 24 },
  container: {
    flex: 1,
    backgroundColor: colors.white,
    overflow: 'hidden',
    alignItems: 'center',
  },
  content: {
    width: '100%',
    maxWidth: 1240,
    paddingHorizontal: SIZE(25),
    flex: 1,
  },
  backButton: {
    marginTop: SIZE(17),
    marginBottom: SIZE(38),
    alignSelf: 'flex-start',
  },
  backButtonCompact: {
    marginTop: SIZE(10),
    marginBottom: SIZE(16),
  },
  title: {
    fontFamily: 'Manrope-ExtraBold',
    fontSize: SIZE(24),
    color: colors.textPrimary,
    marginBottom: SIZE(8),
    marginRight: SIZE(29),
  },
  subtitle: {
    fontFamily: 'Manrope-Regular',
    fontSize: SIZE(14),
    color: colors.textSecondary,
    marginBottom: SIZE(43),
    marginRight: SIZE(29),
    width: '80%',
    lineHeight: SIZE(22),
  },
  resend: {
    fontFamily: 'Manrope-Regular',
    fontSize: SIZE(13),
    color: colors.textSecondary,
    textAlign: 'center',
    marginTop: SIZE(25),
  },
  resendLink: {
    fontFamily: 'Manrope-SemiBold',
    color: colors.primary,
  },
  resendDisabled: {
    color: colors.textSecondary,
  },
  phone: {
    fontFamily: 'Manrope-SemiBold',
    color: colors.textPrimary,
  },
  otpRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: SIZE(28),
  },
  otpBox: {
    width: SIZE(46),
    // width: SIZE(66),
    height: SIZE(53),
    borderBottomWidth: 2,
    borderBottomColor: colors.border,
    borderRadius: 0,
    fontFamily: 'Manrope-Medium',
    fontSize: SIZE(24),
    color: colors.textPrimary,
  },
  otpBoxFilled: {
    borderBottomColor: colors.primary,
  },
});
