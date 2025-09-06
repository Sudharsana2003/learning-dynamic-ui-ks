import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  Dimensions,
  Animated,
} from 'react-native';
import Modal from 'react-native-modal';
import { LinearGradient } from 'expo-linear-gradient';
import { typography } from '../theme/typography';
import {
  getCoinPackages,
  createPurchaseOrder,
  verifyPurchaseOrder,
} from '../api/payment';
import SecurePaymentBg from '../assets/profilePage/SecurePaymentBg.svg';
import CoinIcon from '../assets/videoPlayer/episodeDrawerIcons/CoinIcon.svg';
import CancelIcon from '../assets/profilePage/Cancel.svg';
import CelebrationIcon from '../assets/profilePage/Celebration.svg';

interface CoinPackage {
  id: number;
  coins: number;
  bonus_coins?: number;
  price: number;
  currency: string;
  description?: string;
}

interface CoinPurchaseModalProps {
  isVisible: boolean;
  onClose: () => void;
}

const { width: screenWidth, height: screenHeight } = Dimensions.get('window');

const CoinPurchaseModal: React.FC<CoinPurchaseModalProps> = ({ isVisible, onClose }) => {
  const [showSuccessToast, setShowSuccessToast] = useState(false);
  const [coinPackages, setCoinPackages] = useState<CoinPackage[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [purchasedPackage, setPurchasedPackage] = useState<CoinPackage | null>(null);
  const toastOpacity = useState(new Animated.Value(0))[0];

  useEffect(() => {
    if (isVisible) {
      fetchCoinPackages();
    }
  }, [isVisible]);

  const fetchCoinPackages = async () => {
    try {
      setLoading(true);
      setError(null);
      const response = await getCoinPackages();
      setCoinPackages(response.data);
    } catch (error) {
      console.error('Failed to fetch coin packages:', error);
      setError('Failed to load coin packages');
    } finally {
      setLoading(false);
    }
  };

  const handlePurchase = async (pkg: CoinPackage) => {
    try {
      setLoading(true);
      setError(null);
      
      // Create purchase order
      const orderResponse = await createPurchaseOrder(pkg.id, 'android');
      const orderId = orderResponse.data.order_id;

      // TODO: Replace with real IAP SDK integration
      // For now, simulate a successful receipt
      const receiptData = 'test_receipt_data';

      // Verify purchase
      const verifyResponse = await verifyPurchaseOrder(orderId, receiptData);

      if (verifyResponse.data.success) {
        // Store purchased package for success message
        setPurchasedPackage(pkg);
        
        // Show success toast
        setShowSuccessToast(true);
        
        // Animate toast in
        Animated.timing(toastOpacity, {
          toValue: 1,
          duration: 300,
          useNativeDriver: true,
        }).start();

        // Hide toast after 3 seconds and close modal
        setTimeout(() => {
          Animated.timing(toastOpacity, {
            toValue: 0,
            duration: 300,
            useNativeDriver: true,
          }).start(() => {
            setShowSuccessToast(false);
            setPurchasedPackage(null);
            onClose(); // This will trigger profile refresh in parent
          });
        }, 3000);
      } else {
        setError('Purchase verification failed');
      }
    } catch (error) {
      console.error('Purchase failed:', error);
      setError('Purchase failed. Please try again.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <>
      <Modal
        isVisible={isVisible}
        onBackdropPress={onClose}
        onSwipeComplete={onClose}
        swipeDirection="down"
        style={styles.modal}
        backdropOpacity={0.8}
        animationIn="slideInUp"
        animationOut="slideOutDown"
      >
        <View style={styles.container}>
          {/* Success Toast - Positioned within modal */}
          {showSuccessToast && (
            <Animated.View 
              style={[
                styles.successToast,
                {
                  opacity: toastOpacity,
                  transform: [{
                    translateY: toastOpacity.interpolate({
                      inputRange: [0, 1],
                      outputRange: [-50, 0],
                    })
                  }]
                }
              ]}
            >
              <Text style={[typography.smallText, styles.successToastText]}>Purchase Successful!<CelebrationIcon /></Text>
              <Text style={[typography.smallText, styles.successToastSubtext]}>
                {purchasedPackage ? 
                  `You've successfully purchased ${purchasedPackage.coins + (purchasedPackage.bonus_coins || 0)} coins for ${purchasedPackage.currency === 'INR' ? '₹' : '$'}${purchasedPackage.price}` :
                  "You've successfully purchased coins!"
                }
              </Text>
            </Animated.View>
          )}

          {/* Header */}
          <View style={styles.header}>
            <Text style={[typography.bodyText, styles.title]}>Buy Coins</Text>
            <TouchableOpacity onPress={onClose} style={styles.closeButton}>
              <CancelIcon style={{ padding: 5 }} width={27} height={27} />
            </TouchableOpacity>
          </View>

          <Text style={[typography.smallText, styles.subtitle]}>
            Choose a coin package to purchase with INR
          </Text>

          {/* Loading/Error States */}
          {loading && (
            <View style={styles.loadingContainer}>
              <Text style={[typography.bodyText]}>Loading packages...</Text>
            </View>
          )}
          
          {error && (
            <View style={styles.errorContainer}>
              <Text style={[typography.smallText, styles.errorText]}>{error}</Text>
            </View>
          )}

          {/* Coin Packages */}
          <ScrollView style={styles.packagesContainer} showsVerticalScrollIndicator={false}>
            {coinPackages.map((pkg) => (
              <TouchableOpacity
                key={pkg.id}
                style={[
                  styles.packageItem
                ]}
                onPress={() => handlePurchase(pkg)}
                disabled={loading}
              >
                <LinearGradient
                  colors={['#FFE99E', '#FED974']}
                  style={styles.packageGradient}
                >
                  <View style={styles.coinIcon}>
                    <CoinIcon width={44} height={44} />
                  </View>
                  
                  <View style={styles.packageContent}>
                    <View style={styles.packageHeader}>
                      <Text style={[typography.heading2, styles.coinAmount]}>
                        {pkg.coins} coins
                      </Text>
                      <Text style={[typography.heading2, styles.price]}>
                        {pkg.currency === 'INR' ? '₹' : '$'}{pkg.price}
                      </Text>
                    </View>
                    
                    <View style={styles.packageDetails}>
                      {pkg.bonus_coins && (
                        <Text style={[typography.heading2, styles.bonusText]}>
                          + {pkg.bonus_coins} bonus coins
                        </Text>
                      )}
                      <Text style={[typography.heading2, styles.pricePerCoin]}>
                        {pkg.currency === 'INR' ? '₹' : '$'}{(pkg.price / (pkg.coins + (pkg.bonus_coins || 0))).toFixed(2)}/coin
                      </Text>
                    </View>
                  </View>
                </LinearGradient>
              </TouchableOpacity>
            ))}
          </ScrollView>

          {/* Secure Payment Background */}
          <View style={styles.securePaymentContainer}>
            <SecurePaymentBg width={screenWidth - 40} height={150} />
          </View>
        </View>
      </Modal>
    </>
  );
};

const styles = StyleSheet.create({
  modal: {
    justifyContent: 'flex-end',
    margin: 0,
  },
  container: {
    backgroundColor: '#000',
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    paddingHorizontal: 20,
    paddingTop: 20,
    paddingBottom: 40,
    maxHeight: screenHeight * 0.9,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 10,
  },
  title: {
    color: '#fff',
    fontSize: 24,
  },
  closeButton: {
    padding: 5,
  },
  closeButtonText: {
    color: '#999',
    fontSize: 18,
  },
  subtitle: {
    color: '#fff',
    marginBottom: 20,
    marginHorizontal: 10,
    fontSize: 16
  },
  packagesContainer: {
    maxHeight: 450,
    marginBottom: 20,
  },
  packageItem: {
    borderRadius: 10,
    marginBottom: 12,
    borderColor: 'transparent',
    overflow: 'hidden',
  },
  packageGradient: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 16,
    height: 95
  },
  coinIcon: {
    marginRight: 15,
    width: 24,
    height: 24,
    justifyContent: 'center',
    alignItems: 'center',
  },
  packageContent: {
    flex: 1,
  },
  packageHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 5,
  },
  coinAmount: {
    color: '#5D3208',
    fontSize: 20,
  },
  price: {
    color: '#5D3208',
    fontSize: 20,
  },
  packageDetails: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  bonusText: {
    color: '#8B4513',
    fontSize: 20,
  },
  pricePerCoin: {
    color: '#5D3208',
    fontSize: 20,
  },
  securePaymentContainer: {
    alignItems: 'center',
    marginBottom: 20,
    overflow: 'hidden'
  },
  purchaseButtonText: {
    color: '#fff',
    fontSize: 16,
    fontWeight: 'bold',
  },
  successToast: {
    position: 'absolute',
    bottom: 80,
    left: 20,
    right: 20,
    backgroundColor: '#fff',
    borderRadius: 12,
    padding: 16,
    shadowColor: '#000',
    shadowOffset: {
      width: 0,
      height: 2,
    },
    shadowOpacity: 0.25,
    shadowRadius: 3.84,
    elevation: 5,
    zIndex: 9999,
  },
  successToastText: {
    fontSize: 16,
    marginBottom: 4,
    color: '#0D8C3E',
  },
  successToastSubtext: {
    fontSize: 14,
    opacity: 0.9,
    color: '#000',
  },
  loadingContainer: {
    padding: 20,
    alignItems: 'center',
  },
  errorContainer: {
    padding: 10,
    backgroundColor: '#ff444420',
    borderRadius: 8,
    marginBottom: 10,
  },
  errorText: {
    color: '#ff4444',
    textAlign: 'center',
  },
});

export default CoinPurchaseModal;