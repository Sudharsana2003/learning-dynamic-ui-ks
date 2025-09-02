import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  SafeAreaView,
  Image,
  Alert,
  Clipboard,
} from 'react-native';
import { typography } from '../theme/typography';
import { useNavigation } from '@react-navigation/native';
import { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { RootStackParamList } from '../types/navigation';
import Logo from '../assets/topBar/Logo.svg';
import CoinIcon from '../assets/videoPlayer/episodeDrawerIcons/CoinIcon.svg';
import DualCoinIcon from '../assets/profilePage/DualCoinIcon.svg';
import CopyIcon from '../assets/profilePage/CopyIcon.svg';
import SettingsIcon from '../assets/profilePage/Settings.svg';
import QuestionMark from '../assets/profilePage/QuestionMark.svg';
import RightArrow from '../assets/profilePage/RightArrow.svg';
import MyCoinsCardBG from '../assets/profilePage/MyCoinsCardBG.svg';
import CoinPurchaseModal from './CoinPurchaseScreen';

type ProfileScreenNavigationProp = NativeStackNavigationProp<RootStackParamList>;

const ProfileScreen = () => {
  const navigation = useNavigation<ProfileScreenNavigationProp>();
  const [isCoinPurchaseModalVisible, setIsCoinPurchaseModalVisible] = useState(false);

  const handleGetMoreCoins = () => {
    setIsCoinPurchaseModalVisible(true);
  };

  const handleCloseCoinPurchaseModal = () => {
    setIsCoinPurchaseModalVisible(false);
  };

  const handleSettings = () => {
    // Navigate to settings screen
    console.log('called Settings Route');
  };

  const handleHelpAndFeedback = () => {
    // Navigate to help and feedback screen
    console.log('called HelpAndFeedback Route');
  };

  const handleCopyId = async () => {
    try {
      await Clipboard.setString('214915422');
      Alert.alert('Copied', 'ID copied to clipboard');
    } catch (error) {
      Alert.alert('Error', 'Failed to copy ID');
    }
  };

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.content}>
        {/* Logo */}
        <View style={styles.logoContainer}>
          <Logo width={26} height={36} />
        </View>

        {/* User Profile Section */}
        <View style={styles.profileSection}>
          <View style={styles.userInfo}>
            <View style={styles.avatarContainer}>
              <Image 
                source={{ uri: 'https://visafoto.com/img/passport-photo-original7.jpg' }}
                style={styles.avatar}
              />
            </View>
            <View style={styles.userDetails}>
              <Text style={[typography.heading2, styles.userName]}>Karan</Text>
              <View>
                <Text style={[typography.smallText, styles.userId]}>ID <Text  onPress={handleCopyId}>214915422 <CopyIcon width={12} height={12} /></Text></Text>
              </View>
            </View>
            <TouchableOpacity style={styles.chevronButton}>
              <RightArrow width={6} height={10}/>
            </TouchableOpacity>
          </View>
        </View>

        {/* My Coins Section */}
        <View style={styles.coinsSection}>
          <View style={styles.coinsContainer}>
            <MyCoinsCardBG width="100%" height={150} style={styles.coinsBg} />
            <View style={styles.coinsContent}>
              <View style={styles.coinsHeader}>
                <Text style={[typography.heading2, styles.coinsTitle]}>My Coins</Text>
              </View>
              <View style={styles.coinsBalance}>
                <View style={styles.coinsBalanceRow}>
                  <DualCoinIcon width={30} height={30} />
                  <Text style={[typography.heading2, styles.coinsAmount]}>30</Text>
                  <Text style={[typography.smallText, styles.coinsLabel]}>Coins</Text>
                </View>
                <TouchableOpacity 
                  style={styles.getMoreCoinsButton}
                  onPress={handleGetMoreCoins}
                >
                  <CoinIcon width={20} height={20} />
                  <Text style={[typography.heading2, styles.getMoreCoinsText]}> Get More Coins</Text>
                </TouchableOpacity>
              </View>
              <Text style={[typography.smallText, styles.currentBalance]}>
                Current coin balance
              </Text>
            </View>
          </View>
        </View>

        {/* Menu Options */}
        <View style={styles.menuSection}>
          <TouchableOpacity 
            style={styles.menuItem}
            onPress={handleSettings}
          >
            <View style={styles.menuItemLeft}>
              <View style={styles.menuIcon}>
                <SettingsIcon width={20} height={20} />
              </View>
              <Text style={[typography.bodyText, styles.menuText]}>Settings</Text>
            </View>
           <RightArrow width={6} height={10} stroke="#929596" />
          </TouchableOpacity>

          <TouchableOpacity 
            style={styles.menuItem}
            onPress={handleHelpAndFeedback}
          >
            <View style={styles.menuItemLeft}>
              <View style={styles.menuIcon}>
                <QuestionMark width={20} height={20} />
              </View>
              <Text style={[typography.bodyText, styles.menuText]}>Helps & feedback</Text>
            </View>
            <RightArrow width={6} height={10} stroke="#929596"/>
          </TouchableOpacity>
        </View>
      </View>
      
      <CoinPurchaseModal 
        isVisible={isCoinPurchaseModalVisible}
        onClose={handleCloseCoinPurchaseModal}
      />
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#000',
  },
  content: {
    flex: 1,
    paddingHorizontal: 20,
    paddingTop: 20,
  },
  logoContainer: {
    alignSelf: 'flex-start',
    marginBottom: 30,
  },
  profileSection: {
    marginBottom: 30,
  },
  userInfo: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 15,
  },
  avatarContainer: {
    width: 50,
    height: 50,
    borderRadius: 25,
    overflow: 'hidden',
    marginRight: 15,
  },
  avatar: {
    width: '100%',
    height: '100%',
    backgroundColor: '#666',
  },
  userDetails: {
    flex: 1,
  },
  userName: {
    marginBottom: 4,
  },
  userId: {
    color: '#929596',
  },
  chevronButton: {
    padding: 5,
    color: '#929596',
  },
  coinsSection: {
    marginBottom: 40,
    height: 150,
  },
  coinsContainer: {
    borderRadius: 12,
    position: 'relative',
    overflow: 'hidden',
  },
  coinsBg: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
  },
  coinsContent: {
    padding: 20,
    zIndex: 1,
  },
  coinsHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 5,
    marginTop: 10
  },
  coinsTitle: {
    color: '#5D3208',
    fontSize: 20,
  },
  coinsBalance: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  coinsBalanceRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  coinsAmount: {
    color: '#5D3208',
    fontSize: 28,
    marginHorizontal: 8,
  },
  coinsLabel: {
    color: '#5D3208',
    fontSize: 16,
  },
  getMoreCoinsButton: {
    backgroundColor: '#5D3208',
    borderRadius: 10,
    paddingHorizontal: 16,
    paddingVertical: 8,
    width: 160,
    height: 40,
    flexDirection: 'row',
    alignItems: 'center',
  },
  getMoreCoinsText: {
    color: '#fff',
    fontSize: 15,
  },
  currentBalance: {
    color: '#5D3208',
    fontSize: 12,
  },
  menuSection: {
    marginTop: 20,
  },
  menuItem: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 20
  },
  menuItemLeft: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  menuIcon: {
    width: 23,
    height: 23,
    borderRadius: 12,
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 15,
  },
  menuIconText: {
    color: '#929596',
    fontSize: 16,
  },
  menuText: {
    color: '#929596',
  },
});

export default ProfileScreen;
