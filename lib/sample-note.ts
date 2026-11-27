/**
 * The built-in sample note ("Welcome to the App!") is hard-coded, not stored, so
 * "deleting" it just records a dismissed flag that the home list respects.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';

const KEY = '@studypup/sample-note-dismissed';

export async function isSampleNoteDismissed(): Promise<boolean> {
  try {
    return (await AsyncStorage.getItem(KEY)) === '1';
  } catch {
    return false;
  }
}

export async function dismissSampleNote(): Promise<void> {
  try {
    await AsyncStorage.setItem(KEY, '1');
  } catch {}
}
