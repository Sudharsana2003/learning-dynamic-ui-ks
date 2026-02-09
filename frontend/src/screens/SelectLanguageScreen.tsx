import React, { useState, useEffect } from 'react';
import {
  View,
  ImageBackground,
  TouchableOpacity,
  ActivityIndicator,
  ScrollView,
} from 'react-native';
import GlobalText from '../components/common/GlobalText';
import StyledSolidButton from '../components/StyledSolidButton';
import { useNavigation, useRoute } from '@react-navigation/native';
import { CommonActions } from '@react-navigation/native';
import { updateUserLanguage, getLanguages } from '../api/auth';
import { useUserPreferences } from '../contexts/UserPreferencesContext';
import { usePopup } from '../contexts/PopupContext';
import { showErrorPopup } from '../utils/popupUtils';
import { Language } from '../types/language';
import { typography } from 'theme/typography';
import { getUserProfile } from '../api/user';
import GlobeIcon from '@assets/audioSelection/globe-icon.svg';
import TickIcon from '@assets/audioSelection/tick icon.svg';
import InfoIcon from '@assets/audioSelection/info-icon.svg';
import { useTranslation } from 'react-i18next';
import { useTheme } from '../contexts/ThemeContext';
import BackButton from '@/components/StyledBackButton';

export default function SelectLanguageScreen() {
  const { t } = useTranslation();
  const { showPopupWithAutoClose } = usePopup();
  const { colors } = useTheme();
  const [selectedLanguage, setSelectedLanguage] = useState<string>('ta');
  const [loading, setLoading] = useState(false);
  const [languages, setLanguages] = useState<Language[]>([]);
  const [fetchingLanguages, setFetchingLanguages] = useState(true);
  const navigation = useNavigation<any>();
  const route = useRoute<any>();

  const fromSettings = route.params?.fromSettings || false;

  // Use preferences context for consistent language management
  const { selectedLanguage: currentLanguage, setSelectedLanguage: setUserLanguage } =
    useUserPreferences();

  useEffect(() => {
    const fetchLanguagesAndCurrentSelection = async () => {
      try {
        setFetchingLanguages(true);

        const languagesResponse = await getLanguages();
        setLanguages(languagesResponse.data);

        if (fromSettings) {
          try {
            const profileResponse = await getUserProfile();
            const currentAudioLanguage = profileResponse.data.audio_language;

            if (currentAudioLanguage?.code) {
              setSelectedLanguage(currentAudioLanguage.code);
            } else {
              setSelectedLanguage(currentLanguage || 'ta');
            }
          } catch (profileError) {
            console.error('Failed to fetch user profile:', profileError);
            setSelectedLanguage(currentLanguage || 'ta');
          }
        }
      } catch (error) {
        console.error('Failed to fetch languages:', error);
        const options = showErrorPopup(
          t('select_language_screen.error_title'),
          t('select_language_screen.load_error')
        );
        showPopupWithAutoClose(options);
      } finally {
        setFetchingLanguages(false);
      }
    };

    fetchLanguagesAndCurrentSelection();
  }, [fromSettings, currentLanguage]);

  const toggleLanguageSelection = (languageCode: string) => {
    setSelectedLanguage(languageCode);
  };

  const handleContinue = async () => {
    if (!selectedLanguage) {
      const options = showErrorPopup(
        t('select_language_screen.selection_required'),
        t('select_language_screen.selection_message')
      );
      showPopupWithAutoClose(options);
      return;
    }

    try {
      setLoading(true);
      await updateUserLanguage(selectedLanguage);

      // Update user preferences context (handles async automatically)
      await setUserLanguage(selectedLanguage);

      if (fromSettings) {
        navigation.goBack();
      } else {
        // Reset navigation stack to prevent going back to verification screens
        navigation.dispatch(
          CommonActions.reset({
            index: 0,
            routes: [{ name: 'Root' }],
          })
        );
      }
    } catch (error) {
      console.error(error);
      const options = showErrorPopup(
        t('select_language_screen.error_title'),
        t('select_language_screen.update_error')
      );
      showPopupWithAutoClose(options);
    } finally {
      setLoading(false);
    }
  };

  if (fetchingLanguages) {
    return (
      <View
        style={{
          flex: 1,
          backgroundColor: colors.background.primary,
          justifyContent: 'center',
          alignItems: 'center',
        }}
      >
        <ActivityIndicator size="large" color={colors.status.error} />
        <GlobalText style={[typography.bodyText, { marginTop: 16, color: colors.text.muted }]}>
          {t('select_language_screen.loading')}
        </GlobalText>
      </View>
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: colors.background.primary, paddingHorizontal: 34 }}>
      {/* Back button when from settings */}
      {fromSettings && (
        <View
          style={{
            position: 'absolute',
            top: 30,
            left: 20,
            zIndex: 10,
          }}
        >
          <BackButton onPress={() => navigation.goBack()} color={colors.text.primary} />
        </View>
      )}

      {/* Top scrollable content */}
      <ScrollView style={{ marginTop: 30 }} showsVerticalScrollIndicator={false}>
        {/* Header */}
        <View style={{ alignItems: 'center', marginBottom: 32 }}>
          <GlobeIcon width={59} height={59} />
          <GlobalText
            style={[
              typography.heading1,
              { marginTop: 16, textAlign: 'center', color: colors.text.primary },
            ]}
          >
            {t('select_language_screen.title')}
          </GlobalText>

          <GlobalText
            style={[
              typography.bodyText,
              {
                textAlign: 'center',
                marginTop: 18,
                paddingHorizontal: 16,
                color: colors.text.secondary,
              },
            ]}
          >
            {t('select_language_screen.description')}
          </GlobalText>
        </View>

        {/* Language Grid */}
        <View
          style={{
            flexDirection: 'row',
            flexWrap: 'wrap',
            justifyContent: 'space-between',
            marginTop: 50,
          }}
        >
          {languages.map((lang) => {
            const isSelected = selectedLanguage === lang.code;
            return (
              <TouchableOpacity
                key={lang.code}
                onPress={() => toggleLanguageSelection(lang.code)}
                style={{
                  width: '48%',
                  height: 140,
                  borderRadius: 12,
                  overflow: 'hidden',
                  marginBottom: 16,
                  position: 'relative',
                }}
              >
                {lang.image ? (
                  <ImageBackground
                    source={{ uri: lang.image }}
                    resizeMode="cover"
                    style={{
                      flex: 1,
                      justifyContent: 'flex-end',
                      padding: 10,
                    }}
                    imageStyle={{ borderRadius: 12 }}
                  >
                    <View>
                      <GlobalText style={[typography.bodyText, { color: colors.text.primary }]}>
                        {lang.name}
                      </GlobalText>
                      <GlobalText style={[typography.smallText, { color: colors.text.secondary }]}>
                        {lang.native_name}
                      </GlobalText>
                    </View>
                  </ImageBackground>
                ) : (
                  <View
                    style={{
                      flex: 1,
                      justifyContent: 'flex-end',
                      padding: 10,
                      backgroundColor: colors.background.card,
                      borderRadius: 12,
                    }}
                  >
                    <View>
                      <GlobalText style={[typography.bodyText, { color: colors.text.primary }]}>
                        {lang.name}
                      </GlobalText>
                      <GlobalText style={[typography.smallText, { color: colors.text.secondary }]}>
                        {lang.native_name}
                      </GlobalText>
                    </View>
                  </View>
                )}

                {isSelected && (
                  <View
                    style={{
                      position: 'absolute',
                      top: 8,
                      right: 8,
                      backgroundColor: colors.background.input,
                      borderRadius: 20,
                      padding: 2,
                    }}
                  >
                    <TickIcon width={18} height={18} />
                  </View>
                )}
              </TouchableOpacity>
            );
          })}
        </View>
      </ScrollView>

      {/* Fixed Bottom Section */}
      <View
        style={{
          paddingBottom: 24,
          backgroundColor: colors.background.primary,
          marginBottom: 50,
        }}
      >
        <StyledSolidButton
          title={
            fromSettings ? t('select_language_screen.save') : t('select_language_screen.continue')
          }
          onPress={handleContinue}
          loading={loading}
          disabled={!selectedLanguage}
        />

        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'center',
            marginTop: 12,
          }}
        >
          <InfoIcon width={19} height={19} style={{ marginRight: 6 }} />
          <GlobalText
            style={[
              typography.smallText,
              {
                color: colors.text.muted,
                fontSize: 12,
              },
            ]}
          >
            {t('select_language_screen.info_note')}
          </GlobalText>
        </View>
      </View>
    </View>
  );
}
