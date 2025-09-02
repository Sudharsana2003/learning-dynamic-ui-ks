import React, { useState } from 'react';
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
import SecurePaymentBg from '../assets/profilePage/SecurePaymentBg.svg';
import CoinIcon from '../assets/videoPlayer/episodeDrawerIcons/CoinIcon.svg';
import CancelIcon from '../assets/profilePage/Cancel.svg';
import CelebrationIcon from '../assets/profilePage/Celebration.svg';

interface CoinPackage {
  id: string;
  coins: number;
  bonus: number;
  price: string;
  pricePerCoin: string;
}

interface CoinPurchaseModalProps {
  isVisible: boolean;
  onClose: () => void;
}

const { width: screenWidth, height: screenHeight } = Dimensions.get('window');

const CoinPurchaseModal: React.FC<CoinPurchaseModalProps> = ({ isVisible, onClose }) => {
  const [showSuccessToast, setShowSuccessToast] = useState(false);
  const toastOpacity = useState(new Animated.Value(0))[0];

  const coinPackages: CoinPackage[] = [
    {
      id: 'small',
      coins: 120,
      bonus: 20,
      price: '₹100',
      pricePerCoin: '₹0.83/coin',
    },
    {
      id: 'medium',
      coins: 250,
      bonus: 50,
      price: '₹200',
      pricePerCoin: '₹0.80/coin',
    },
    {
      id: 'large',
      coins: 450,
      bonus: 100,
      price: '₹350',
      pricePerCoin: '₹0.78/coin',
    },
    {
      id: 'xl',
      coins: 600,
      bonus: 100,
      price: '₹500',
      pricePerCoin: '₹0.83/coin',
    },
  ];

  const handlePurchase = () => {
    // Simulate purchase success
    setShowSuccessToast(true);
    
    // Animate toast in
    Animated.timing(toastOpacity, {
      toValue: 1,
      duration: 300,
      useNativeDriver: true,
    }).start();

    // Hide toast after 3 seconds
    setTimeout(() => {
      Animated.timing(toastOpacity, {
        toValue: 0,
        duration: 300,
        useNativeDriver: true,
      }).start(() => {
        setShowSuccessToast(false);
      });
    }, 3000);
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
                You've successfully purchased 700 coins for ₹500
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

          {/* Coin Packages */}
          <ScrollView style={styles.packagesContainer} showsVerticalScrollIndicator={false}>
            {coinPackages.map((pkg) => (
              <TouchableOpacity
                key={pkg.id}
                style={[
                  styles.packageItem
                ]}
                onPress={() => handlePurchase()}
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
                        {pkg.price}
                      </Text>
                    </View>
                    
                    <View style={styles.packageDetails}>
                      <Text style={[typography.heading2, styles.bonusText]}>
                        + {pkg.bonus} bonus coins
                      </Text>
                      <Text style={[typography.heading2, styles.pricePerCoin]}>
                        {pkg.pricePerCoin}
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
});

export default CoinPurchaseModal;