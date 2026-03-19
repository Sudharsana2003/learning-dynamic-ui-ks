import React from 'react';
import { View, Image } from 'react-native';
import GlobalText from '../components/common/GlobalText';
import { useNavigation } from '@react-navigation/native';
import StyledSolidButton from '../components/StyledSolidButton';
import KeyboardAwareContainer from '../components/KeyboardAwareContainer';
import { KS_HORIZONTAL_LOGO } from '@/constants/logos';
import VerifiedLogo from '@assets/loginVerification/Verified-shield-icon.svg';
import { typography } from 'theme/typography';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { CommonActions } from '@react-navigation/native';
import { useTranslation } from 'react-i18next';
import { scaleSize } from '../utils/responsiveUtils';
import { useTheme } from '../contexts/ThemeContext';
import { getLanguages, updateUserLanguage } from '../api/auth';
import { useUserPreferences } from '../contexts/UserPreferencesContext';

const VerificationSuccessScreen: React.FC = () => {
  const { t } = useTranslation();
  const navigation = useNavigation<any>();
  const { colors, isDark } = useTheme();
  const { setSelectedLanguage } = useUserPreferences();

  const handleExplorePress = async () => {
    try {
      const isNewUser = await AsyncStorage.getItem('isNewUser');
      if (isNewUser === 'true') {
        await AsyncStorage.removeItem('isNewUser');

        // Check how many languages are active
        try {
          const response = await getLanguages();
          const languages = response.data || [];

          if (languages.length === 1) {
            // Only one language — auto-set it and skip selection screen
            await updateUserLanguage(languages[0].code);
            await setSelectedLanguage(languages[0].code);
            navigation.dispatch(
              CommonActions.reset({
                index: 0,
                routes: [{ name: 'Root' }],
              })
            );
            return;
          }
        } catch {
          // If language fetch fails, fall through to SelectLanguageScreen
        }

        // Multiple languages — show selection screen
        navigation.dispatch(
          CommonActions.reset({
            index: 0,
            routes: [{ name: 'SelectLanguageScreen' }],
          })
        );
      } else {
        // Existing user - go directly to main app
        navigation.dispatch(
          CommonActions.reset({
            index: 0,
            routes: [{ name: 'Root' }],
          })
        );
      }
    } catch {
      // Fallback to language selection with reset
      navigation.dispatch(
        CommonActions.reset({
          index: 0,
          routes: [{ name: 'SelectLanguageScreen' }],
        })
      );
    }
  };

  return (
    <KeyboardAwareContainer
      style={{ flex: 1, backgroundColor: colors.background.primary }}
      contentContainerStyle={{ paddingHorizontal: 20, paddingTop: 24 }}
      footer={
        <View style={{ marginBottom: scaleSize(54) }}>
          <StyledSolidButton
            title={t('verification_success_screen.button')}
            onPress={handleExplorePress}
          />
        </View>
      }
    >
      {/* Main content */}
      <View style={{ alignItems: 'center' }}>
        {/* Logo */}
        <View style={{ marginBottom: 12, alignItems: 'center' }}>
          <Image
            source={KS_HORIZONTAL_LOGO}
            style={{ width: 200, height: 60, resizeMode: 'contain' }}
          />
        </View>

        {/* Horizontal line */}
        <View
          style={{
            height: 1,
            backgroundColor: colors.border.primary,
            marginBottom: 24,
            alignSelf: 'stretch',
          }}
        />

        {/* Illustration */}
        <View style={{ marginBottom: 20 }}>
          <VerifiedLogo width={90} height={109} />
        </View>

        {/* Title */}
        <GlobalText style={[typography.heading1, { marginBottom: 12, color: colors.text.primary }]}>
          {t('verification_success_screen.title')}
        </GlobalText>
        <GlobalText
          style={[
            typography.heading2,
            { marginBottom: 10, textAlign: 'center', color: colors.text.primary },
          ]}
        >
          {t('verification_success_screen.message')}
        </GlobalText>
      </View>
    </KeyboardAwareContainer>
  );
};

export default VerificationSuccessScreen;
