import { useCallback, useEffect, useState } from 'react';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import type { RootStackParamList } from '@/types/navigation';
import type { WeekendPassOffer, WeekendPassActiveResponse } from '@/types/payment';
import { getActiveWeekendOffer } from '@/api/payment';
import FeatureFlagService from '@/services/FeatureFlagService';

interface UseWeekendOfferResult {
  offer: WeekendPassOffer | null;
  eligible: boolean;
  alreadyPurchased: boolean;
  loading: boolean;
  activePass: WeekendPassActiveResponse['active_pass'] | null;
  navigate: () => void;
  refresh: () => Promise<void>;
}

export const useWeekendOffer = (): UseWeekendOfferResult => {
  const [offer, setOffer] = useState<WeekendPassOffer | null>(null);
  const [eligible, setEligible] = useState(false);
  const [alreadyPurchased, setAlreadyPurchased] = useState(false);
  const [activePass, setActivePass] = useState<WeekendPassActiveResponse['active_pass'] | null>(
    null
  );
  const [loading, setLoading] = useState(true);
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();

  const check = useCallback(async () => {
    try {
      // Check feature flag first — skip API call if disabled
      const featureEnabled = await FeatureFlagService.isWeekendPassEnabled();
      if (!featureEnabled) {
        setEligible(false);
        setOffer(null);
        return;
      }

      const response = await getActiveWeekendOffer();
      const data = response.data;
      setOffer(data.offer);
      setEligible(data.eligible);
      setAlreadyPurchased(data.already_purchased);
      setActivePass(data.active_pass ?? null);
    } catch (error) {
      console.error('[useWeekendOffer] Failed to check eligibility:', error);
      setEligible(false);
      setOffer(null);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    check();
  }, [check]);

  const navigate = useCallback(() => {
    navigation.navigate('WeekendPassScreen');
  }, [navigation]);

  return { offer, eligible, alreadyPurchased, loading, activePass, navigate, refresh: check };
};
