import React, { useContext } from 'react';
import { View, Image, StyleSheet, Text, TouchableOpacity } from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useNavigation, useRoute, CommonActions } from '@react-navigation/native';
import { useTranslation } from 'react-i18next';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { scaleSize, scaleFontSize } from '@/utils/responsiveUtils';
import { getLanguages, updateUserLanguage } from '@/api/auth';
import { useUserPreferences } from '@/contexts/UserPreferencesContext';
import { AuthContext } from '@/contexts/AuthContext';
import { getNavigationRef } from '@/utils/sessionUtils';

import VerifiedLogo from '@assets/loginVerification/Verified-shield-icon.svg';
import { KS_HORIZONTAL_LOGO } from '@/constants/logos';
import { useTheme } from '@/contexts/ThemeContext';

const COVER_IMAGE = require('@assets/login/CoverImage.png');

const VerificationPage: React.FC = () => {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const navigation = useNavigation<any>();
  const insets = useSafeAreaInsets();
  const { setSelectedLanguage } = useUserPreferences();
  const { signIn } = useContext(AuthContext);
  const route = useRoute<any>();
  const accessToken: string = route.params?.accessToken;

  const handleExplorePress = async () => {
    try {
      const isNewUser = await AsyncStorage.getItem('isNewUser');

      if (isNewUser === 'true') {
        await AsyncStorage.removeItem('isNewUser');
        // Sign in first so language API calls are authenticated
        await signIn(accessToken);
        // Auth stack now active — use global ref for subsequent navigation
        setTimeout(async () => {
          try {
            const response = await getLanguages();
            const languages = response.data || [];
            if (languages.length === 1) {
              await updateUserLanguage(languages[0].code);
              await setSelectedLanguage(languages[0].code);
              // Root is already shown by default
            } else {
              getNavigationRef()?.dispatch(
                CommonActions.reset({ index: 0, routes: [{ name: 'SelectLanguageScreen' }] })
              );
            }
          } catch {
            getNavigationRef()?.dispatch(
              CommonActions.reset({ index: 0, routes: [{ name: 'SelectLanguageScreen' }] })
            );
          }
        }, 100);
      } else {
        // Existing user — sign in and auth stack auto-shows Root
        await signIn(accessToken);
      }
    } catch {
      await signIn(accessToken);
    }
  };

  return (
    <View style={styles.container}>
      {/* Cover image with gradient overlay */}
      <View style={styles.coverWrapper}>
        <Image source={COVER_IMAGE} style={styles.coverImage} resizeMode="cover" />
        <LinearGradient
          colors={['transparent', 'transparent', 'rgba(0,0,0,0.35)', 'rgba(0,0,0,0.75)', '#000000']}
          locations={[0, 0.25, 0.55, 0.8, 1]}
          style={StyleSheet.absoluteFill}
        />
      </View>

      <View style={styles.safeArea}>
        <View style={[styles.content, { paddingBottom: insets.bottom + scaleSize(48) }]}>
          {/* Logo */}
          <View style={styles.logoContainer}>
            <Image
              source={KS_HORIZONTAL_LOGO}
              style={{ width: scaleSize(280), height: scaleSize(110), resizeMode: 'contain' }}
            />
          </View>

          {/* Shield icon */}
          <View style={styles.iconContainer}>
            <VerifiedLogo width={scaleSize(90)} height={scaleSize(109)} />
          </View>

          {/* Title */}
          <Text style={styles.title}>{t('verification_success_screen.title')}</Text>

          {/* Subtitle */}
          <Text style={styles.subtitle}>{t('verification_success_screen.message')}</Text>

          {/* Start Exploring button */}
          <TouchableOpacity
            onPress={handleExplorePress}
            activeOpacity={0.85}
            style={styles.buttonWrapper}
          >
            <LinearGradient
              colors={[
                colors.brand.gradientStart,
                colors.brand.gradientMid,
                colors.brand.gradientEnd,
              ]}
              locations={[0, 0.3, 1]}
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 1 }}
              style={styles.button}
            >
              <Text style={styles.buttonText}>{t('verification_success_screen.button')}</Text>
            </LinearGradient>
          </TouchableOpacity>
        </View>
      </View>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#000000',
  },
  coverWrapper: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: '50%',
  },
  coverImage: {
    width: '100%',
    height: '100%',
  },
  safeArea: {
    flex: 1,
    justifyContent: 'flex-end',
  },
  content: {
    paddingHorizontal: scaleSize(20),
    alignItems: 'center',
  },
  logoContainer: {
    alignItems: 'center',
    marginBottom: scaleSize(32),
  },
  iconContainer: {
    marginBottom: scaleSize(24),
  },
  title: {
    color: '#FFFFFF',
    fontSize: scaleFontSize(22),
    fontWeight: '700',
    textAlign: 'center',
    marginBottom: scaleSize(10),
  },
  subtitle: {
    color: 'rgba(255,255,255,0.75)',
    fontSize: scaleFontSize(15),
    textAlign: 'center',
    lineHeight: scaleFontSize(22),
    marginBottom: scaleSize(36),
  },
  buttonWrapper: {
    width: '100%',
    borderRadius: scaleSize(50),
    overflow: 'hidden',
  },
  button: {
    height: scaleSize(52),
    justifyContent: 'center',
    alignItems: 'center',
    borderRadius: scaleSize(50),
  },
  buttonText: {
    color: '#FFFFFF',
    fontSize: scaleFontSize(16),
    fontWeight: '600',
  },
});

export default VerificationPage;
