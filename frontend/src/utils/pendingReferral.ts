import * as SecureStore from 'expo-secure-store';

const KEY = 'pending_referral_code';
const KNOWN_PATHS = ['video', 'trailer', 'coins'];

export function extractReferralCodeFromUrl(url: string): string | null {
  const match = url.match(/(?:kadhaishorts\.com\/|kadhaishorts:\/\/)([^/?#\s/]+)(?:[/?#]|$)/);
  if (!match) return null;
  const segment = match[1];
  if (KNOWN_PATHS.includes(segment)) return null;
  return segment;
}

export async function storePendingReferralCode(code: string): Promise<void> {
  await SecureStore.setItemAsync(KEY, code);
}

export async function getPendingReferralCode(): Promise<string | null> {
  const code = await SecureStore.getItemAsync(KEY);
  return code ?? null;
}

export async function clearPendingReferralCode(): Promise<void> {
  await SecureStore.deleteItemAsync(KEY);
}
