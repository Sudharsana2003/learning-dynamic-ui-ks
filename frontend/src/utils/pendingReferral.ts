import * as SecureStore from 'expo-secure-store';

const KEY = 'pending_referral_code';

export function extractReferralCodeFromUrl(url: string): string | null {
  const match = url.match(
    /(?:kadhaishorts\.com\/|kadhaishorts:\/\/)referral\/([^/?#\s]+)(?:[/?#]|$)/
  );
  if (!match) return null;
  return match[1];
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
