import React, { useEffect } from 'react';
import { ActivityIndicator, Platform, StyleSheet, View } from 'react-native';
import { NativeStackScreenProps } from '@react-navigation/native-stack';
import { RootStackParamList } from '../navigations/Navigation';
import colors from '../themes/colors';

const APP_STORE_URL = 'https://apps.apple.com/in/app/aptly-care/id6798915670';
const PLAY_STORE_URL = 'https://play.google.com/store/apps/details?id=com.aptly.aptlycareapp';

const ANDROID_INTENT_URL =
  `intent://app.aptly.care/app#Intent;scheme=https;package=com.aptly.aptlycareapp;` +
  `S.browser_fallback_url=${encodeURIComponent(PLAY_STORE_URL)};end`;

type Props = NativeStackScreenProps<RootStackParamList, 'GetApp'>;

/**
 * app.aptly.care/app — "open the Aptly app" link.
 *
 * When the app is installed the OS opens it directly (Android App Links /
 * iOS universal links via .well-known), so this page only loads without it:
 *   - Android browser → open the app via intent://, Play Store if not installed
 *   - iOS browser     → App Store
 *   - Desktop / other → the web Home at app.aptly.care/
 * Not indexed (not in INDEXABLE_ROUTES) and not in the sitemap.
 */
export default function GetAppScreen({ navigation }: Props) {
  useEffect(() => {
    if (Platform.OS === 'web' && typeof navigator !== 'undefined') {
      const ua = navigator.userAgent;
      if (/Android/i.test(ua)) {
        // App Links don't fire when the page is already open in the browser
        // (typed URL, some in-app browsers). This intent opens the app if it is
        // installed, otherwise Chrome goes to the Play Store fallback.
        window.location.replace(ANDROID_INTENT_URL);
        return;
      }
      if (/iPad|iPhone|iPod/.test(ua)) {
        // replace: Back from the store doesn't land on this redirect again.
        // (If the app is installed, the App Store page shows "Open".)
        window.location.replace(APP_STORE_URL);
        return;
      }
    }
    navigation.reset({ index: 0, routes: [{ name: 'Main' }] });
  }, [navigation]);

  return (
    <View style={styles.container}>
      <ActivityIndicator color={colors.primary} />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.white },
});
