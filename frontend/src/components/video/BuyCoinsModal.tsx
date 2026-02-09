import React, { useEffect, useState, useCallback } from 'react';
import { View, Text, TouchableOpacity, FlatList, StyleSheet, Pressable } from 'react-native';
import CoinIcon from '@assets/videoPlayer/episodeDrawerIcons/CoinIcon.svg';
import { getCoinPackages } from '../../api/payment';
import { PurchaseService, CoinPackage } from '../../services/PurchaseService';
import { LinearGradient } from 'expo-linear-gradient';
import { typography } from 'theme/typography';
import { useTranslation } from 'react-i18next';
import { useTheme } from '../../contexts/ThemeContext';

interface BuyCoinsModalProps {
  visible: boolean;
  episodeCost: any; // from parent
  userBalance: number; // from parent
  onClose: () => void;
  onPurchaseSuccess: () => void;
  onModalHide?: () => void;
}

const BuyCoinsModal: React.FC<BuyCoinsModalProps> = ({
  visible,
  episodeCost,
  userBalance,
  onClose,
  onPurchaseSuccess,
  onModalHide,
}) => {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const [packages, setPackages] = useState<CoinPackage[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fetchCoinPackages = useCallback(async () => {
    try {
      setLoading(true);
      setError(null);
      const response = await getCoinPackages();
      setPackages(response.data);
    } catch (error) {
      console.error('Failed to fetch coin packages:', error);
      setError(t('buy_coins_modal.failed_to_load_packages'));
    } finally {
      setLoading(false);
    }
  }, [t]);

  useEffect(() => {
    if (visible) {
      fetchCoinPackages();
    }
  }, [visible, fetchCoinPackages]);

  const handleBuy = async (pkg: CoinPackage) => {
    await PurchaseService.purchaseCoinPackage(pkg, {
      onLoading: setLoading,
      onError: (error) => setError(error),
      onSuccess: (totalCoins, price, currency) => {
        // Trigger success callback and close modal
        onPurchaseSuccess();
        onClose();
      },
    });
  };

  if (!visible) return null;

  return (
    <View style={styles.overlay}>
      <Pressable style={styles.backdrop} onPress={onClose} />
      <View style={[styles.container, { backgroundColor: colors.background.secondary }]}>
        {/* Drag Handle */}
        <View style={[styles.dragHandle, { backgroundColor: colors.border.primary }]} />
        <Text style={[typography.heading1, { marginBottom: 20, color: colors.text.primary }]}>
          {t('buy_coins_modal.title')}
        </Text>

        {/* Episode & Balance Info */}
        <View style={styles.infoRowWrapper}>
          <View style={[styles.infoRow, { marginRight: 20 }]}>
            <Text style={[typography.smallText, { marginRight: 4, color: colors.text.secondary }]}>
              {t('buy_coins_modal.this_episode')}{' '}
            </Text>
            <CoinIcon width={16} height={16} />
            <Text
              style={[
                typography.smallText,
                { fontWeight: 'bold', marginLeft: 4, color: colors.text.primary },
              ]}
            >
              {episodeCost}
            </Text>
          </View>
          <View style={styles.infoRow}>
            <Text style={[typography.smallText, { marginRight: 4, color: colors.text.secondary }]}>
              {t('buy_coins_modal.balance')}{' '}
            </Text>
            <CoinIcon width={16} height={16} />
            <Text
              style={[
                typography.smallText,
                { fontWeight: 'bold', marginLeft: 4, color: colors.text.primary },
              ]}
            >
              {userBalance}
            </Text>
          </View>
        </View>

        {/* Loading/Error */}
        {loading && (
          <Text
            style={[
              typography.smallText,
              { color: colors.text.muted, textAlign: 'center', marginBottom: 8 },
            ]}
          >
            {t('buy_coins_modal.loading')}
          </Text>
        )}
        {error ? (
          <Text style={[typography.smallText, { color: colors.status.error, marginBottom: 8 }]}>
            {error}
          </Text>
        ) : null}

        {/* Coin Packages Grid */}
        <FlatList
          data={packages}
          keyExtractor={(item) => item.id.toString()}
          numColumns={2}
          columnWrapperStyle={styles.row}
          contentContainerStyle={{ paddingBottom: 24 }}
          renderItem={({ item }) => (
            <TouchableOpacity
              style={styles.packageWrapper} // wrapper controls spacing & width
              onPress={() => handleBuy(item)}
              disabled={loading}
            >
              <LinearGradient
                colors={['#484445', '#8F8D83']}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={styles.packageCard}
              >
                <View style={styles.coinRow}>
                  <CoinIcon style={{ marginTop: 4 }} width={20} height={20} />
                  <Text style={[typography.heading2, { marginLeft: 6, color: '#FFFFFF' }]}>
                    {item.coins}
                  </Text>
                  {item.bonus_coins ? (
                    <Text style={[typography.smallText, { marginLeft: 6, color: '#FFFFFF' }]}>
                      +{item.bonus_coins}
                    </Text>
                  ) : null}
                </View>
                <Text style={[typography.smallText, { color: '#FFFFFF' }]}>
                  {item.currency === 'INR' ? '₹' : '$'} {item.price}
                </Text>
              </LinearGradient>
            </TouchableOpacity>
          )}
        />
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  overlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    justifyContent: 'flex-end',
    zIndex: 300,
    elevation: 300,
  },
  backdrop: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(0, 0, 0, 0.5)',
  },
  container: {
    borderTopLeftRadius: 16,
    borderTopRightRadius: 16,
    paddingHorizontal: 20,
    paddingTop: 12,
    maxHeight: '70%',
  },
  dragHandle: {
    alignSelf: 'center',
    width: 40,
    height: 4,
    borderRadius: 2,
    marginBottom: 12,
  },
  infoRowWrapper: {
    flexDirection: 'row',
    marginBottom: 16,
  },
  infoRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  row: {
    justifyContent: 'space-between',
  },
  packageWrapper: {
    width: '48%',
    marginVertical: 2,
    marginHorizontal: 2,
  },
  packageCard: {
    borderRadius: 12,
    marginVertical: 2,
    padding: 8,
  },
  coinRow: { flexDirection: 'row', alignItems: 'center', marginBottom: 6 },
});

export default BuyCoinsModal;
