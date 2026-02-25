import React, { useState, useCallback } from 'react';
import { View, StyleSheet, TouchableOpacity } from 'react-native';
import GlobalText from '../common/GlobalText';
import SearchIcon from '../../assets/topBar/Search.svg';
import CoinsPurchaseIcon from '../../assets/topBar/CoinsPurchaseIcon.svg';
import GiftIcon from '../../assets/searchScreen/gift.svg';
import { scaleSize, getResponsiveSpacing } from '../../utils/responsiveUtils';
import { useTranslation } from 'react-i18next';
import { useTheme } from '../../contexts/ThemeContext';
import { useNavigation } from '@react-navigation/native';
import { useUserBalance } from '../../contexts/UserBalanceContext';
import ComingSoonPopup from '../common/ComingSoonPopup';

type Props = {
  onPressSearch: () => void;
  onPressCoinPurchase: () => void;
};

const Topbar = React.memo(({ onPressSearch, onPressCoinPurchase }: Props) => {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const { coinSystemEnabled } = useUserBalance();
  const [showComingSoon, setShowComingSoon] = useState(false);

  const navigation = useNavigation<any>();

  // const handleGiftPress = useCallback(() => {
  //   navigation.navigate('RewardsScreen');
  // }, [navigation]);

  const handleGiftPress = useCallback(() => {
    setShowComingSoon(true);
  }, []);

  const handleCloseComingSoon = useCallback(() => {
    setShowComingSoon(false);
  }, []);

  return (
    <View style={styles.header}>
      <TouchableOpacity
        style={[
          styles.searchBar,
          { backgroundColor: colors.background.secondary, borderColor: colors.border.primary },
        ]}
        onPress={onPressSearch}
        activeOpacity={0.7}
      >
        <SearchIcon width={16} height={16} fill={colors.text.muted} />
        <GlobalText style={[styles.searchPlaceholder, { color: colors.text.muted }]}>
          {t('topbar.search')}
        </GlobalText>
      </TouchableOpacity>

      {coinSystemEnabled && (
        <TouchableOpacity
          style={styles.coinContainer}
          onPress={onPressCoinPurchase}
          activeOpacity={0.7}
        >
          <CoinsPurchaseIcon width={30} height={30} />
        </TouchableOpacity>
      )}

      {coinSystemEnabled && (
        <TouchableOpacity
          style={styles.coinContainer}
          activeOpacity={0.7}
          onPress={handleGiftPress}
        >
          <GiftIcon width={30} height={30} />
        </TouchableOpacity>
      )}

      <ComingSoonPopup
        visible={showComingSoon}
        message={t('common.coming_soon_popup.message')}
        onClose={handleCloseComingSoon}
      />
    </View>
  );
});

const styles = StyleSheet.create({
  header: {
    paddingHorizontal: getResponsiveSpacing(16),
    paddingTop: scaleSize(12),
    paddingBottom: scaleSize(8),
    flexDirection: 'row',
    alignItems: 'center',
    gap: getResponsiveSpacing(12),
  },
  searchBar: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: scaleSize(8),
    paddingHorizontal: scaleSize(12),
    paddingVertical: scaleSize(10),
    gap: scaleSize(8),
  },
  searchPlaceholder: {
    fontSize: scaleSize(14),
  },
  coinContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: scaleSize(4),
  },
  coinBalance: {
    color: '#FFFFFF',
    fontSize: scaleSize(14),
    fontWeight: '600',
  },
});

export default Topbar;
