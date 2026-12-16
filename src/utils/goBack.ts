import { RootStackParamList } from '../navigations/Navigation';
import { getQrFlow } from './qrFlow';

type NavLike = {
  canGoBack: () => boolean;
  goBack: () => void;
  reset: (state: { index: number; routes: { name: keyof RootStackParamList; params?: object }[] }) => void;
};

/**
 * Goes back when there is history. When the screen was opened directly
 * (deep link, page refresh, search result) there is nothing to go back to,
 * so fall back to a root screen instead of doing nothing.
 *
 * Inside the QR clinic flow (see utils/qrFlow) the fallback is that clinic's
 * page, not Home, so the visitor stays in the clinic's booking flow.
 */
export function goBackOrHome(
  navigation: NavLike,
  fallback: keyof RootStackParamList = 'Main',
) {
  if (navigation.canGoBack()) {
    navigation.goBack();
    return;
  }
  const flow = getQrFlow();
  if (flow && fallback === 'Main') {
    navigation.reset({ index: 0, routes: [{ name: 'HospitalDetail', params: { id: flow.clinicId } }] });
    return;
  }
  navigation.reset({ index: 0, routes: [{ name: fallback }] });
}
