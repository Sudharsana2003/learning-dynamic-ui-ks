import React from 'react';
import { View, StyleSheet, Linking, Platform, TouchableOpacity } from 'react-native';
import { useTranslation } from 'react-i18next';
import { LinearGradient } from 'expo-linear-gradient';
import { useTheme } from '../contexts/ThemeContext';
import GlobalText from './common/GlobalText';
import { scaleSize, scaleFontSize } from '../utils/responsiveUtils';

// Store URLs - update these with actual app IDs
const APP_STORE_URL = 'https://apps.apple.com/app/kadhai-shorts/id6740643797';
const PLAY_STORE_URL = 'https://play.google.com/store/apps/details?id=com.kadhaishorts.app';

/**
 * Opens the appropriate app store based on platform.
 */
export const openAppStore = () => {
  const url = Platform.OS === 'ios' ? APP_STORE_URL : PLAY_STORE_URL;
  Linking.openURL(url);
};

/**
 * ForcedUpdateScreen - Blocking screen shown when app requires mandatory update.
 */
export default function ForcedUpdateScreen() {
  const { t } = useTranslation();
  const { colors } = useTheme();

  return (
    <View style={[styles.container, { backgroundColor: colors.background.primary }]}>
      <View style={styles.content}>
        <GlobalText style={[styles.title, { color: colors.text.primary }]}>
          {t('forced_update_screen.title')}
        </GlobalText>
        <GlobalText style={[styles.message, { color: colors.text.secondary }]}>
          {t('forced_update_screen.message')}
        </GlobalText>
      </View>

      <TouchableOpacity onPress={openAppStore} activeOpacity={0.8} style={styles.buttonWrapper}>
        <LinearGradient
          colors={['#CF2E4E', '#FF6B35']}
          start={{ x: 0, y: 0.5 }}
          end={{ x: 1, y: 0.5 }}
          style={styles.button}
        >
          <GlobalText style={styles.buttonText}>
            {t('forced_update_screen.update_button')}
          </GlobalText>
        </LinearGradient>
      </TouchableOpacity>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: scaleSize(24),
  },
  content: {
    alignItems: 'center',
    marginBottom: scaleSize(40),
  },
  title: {
    fontSize: scaleFontSize(28),
    fontFamily: 'Roboto_700Bold',
    marginBottom: scaleSize(16),
    textAlign: 'center',
  },
  message: {
    fontSize: scaleFontSize(16),
    fontFamily: 'Roboto_400Regular',
    textAlign: 'center',
    lineHeight: scaleFontSize(24),
    paddingHorizontal: scaleSize(16),
  },
  buttonWrapper: {
    width: '100%',
    maxWidth: scaleSize(280),
  },
  button: {
    paddingVertical: scaleSize(14),
    paddingHorizontal: scaleSize(32),
    borderRadius: 25,
    alignItems: 'center',
    justifyContent: 'center',
  },
  buttonText: {
    fontSize: scaleFontSize(16),
    fontFamily: 'Roboto_700Bold',
    color: '#FFFFFF',
  },
});
