import React from 'react';
import {
  Modal,
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
} from 'react-native';
import { useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { RootStackParamList } from '../navigations/Navigation';
import colors from '../themes/colors';
import { SIZE } from '../themes/sizes';
import PrimaryButton from './PrimaryButton';
import { saveLoginReturn } from '../utils/loginReturn';

type Props = {
  visible: boolean;
  onClose: () => void;
  /** Defaults to the appointments wording */
  message?: string;
};

export default function LoginModal({ visible, onClose, message = 'Please login to view your appointments.' }: Props) {
  const navigation =
    useNavigation<NativeStackNavigationProp<RootStackParamList>>();

  const handleLogin = () => {
    onClose();
    // Come back to this screen after OTP instead of Home
    saveLoginReturn(navigation);
    navigation.navigate('PhoneNumber');
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onClose}>
      <TouchableOpacity style={styles.backdrop} activeOpacity={1} onPress={onClose}>
        <TouchableOpacity style={styles.card} activeOpacity={1} onPress={() => {}}>
          <Text allowFontScaling={false} style={styles.title}>
            Login Required
          </Text>
          <Text allowFontScaling={false} style={styles.subtitle}>
            {message}
          </Text>
          <PrimaryButton label="Login" onPress={handleLogin} />
          <TouchableOpacity onPress={onClose}>
            <Text allowFontScaling={false} style={styles.cancelText}>
              Cancel
            </Text>
          </TouchableOpacity>
        </TouchableOpacity>
      </TouchableOpacity>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: colors.overlayDark,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: SIZE(24),
  },
  card: {
    backgroundColor: colors.white,
    borderRadius: SIZE(20),
    padding: SIZE(24),
    width: '100%',
    maxWidth: 480,
    gap: SIZE(12),
  },
  title: {
    fontFamily: 'Manrope-ExtraBold',
    fontSize: SIZE(18),
    color: colors.textPrimary,
  },
  subtitle: {
    fontFamily: 'Manrope-Regular',
    fontSize: SIZE(13),
    color: colors.textSecondary,
    marginBottom: SIZE(4),
  },
  cancelText: {
    fontFamily: 'Manrope-Medium',
    fontSize: SIZE(14),
    color: colors.textMuted,
    textAlign: 'center',
  },
});
