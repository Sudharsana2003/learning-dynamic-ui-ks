import React, { useState, useEffect } from 'react';
import {
  View,
  TouchableOpacity,
  ImageBackground,
  ActivityIndicator,
  ScrollView,
} from 'react-native';
import GlobalText from '@/components/common/GlobalText';
import StyledSolidButton from '@/components/StyledSolidButton';
import { useNavigation, useRoute } from '@react-navigation/native';
import { useTranslation } from 'react-i18next';
import { typography } from '@/theme/typography';
import GlobeIcon from '@assets/audioSelection/globe-icon.svg';
import TickIcon from '@assets/audioSelection/tick icon.svg';
import InfoIcon from '@assets/audioSelection/info-icon.svg';
import AsyncStorage from '@react-native-async-storage/async-storage';
import i18n from 'i18next';
import { useUserPreferences } from '@/contexts/UserPreferencesContext';
import { useLanguages } from '@/contexts/LanguagesContext';
import { trackEvent, trackScreenView } from '@/services/posthog';
import { useTheme } from '../contexts/ThemeContext';

// Key for storing UI (app interface) language separately from audio preference
const APP_UI_LANGUAGE_KEY = 'appUiLanguage';

export default function AppLanguageScreen() {
  const { t } = useTranslation();
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const { colors } = useTheme();
  const fromSettings = route.params?.fromSettings || false;

  // Available languages (reuse audio languages list for UI selection)
  const { languages } = useLanguages();

  // Currently active i18n language
  const currentUiLang = i18n.language || 'en';
  const { appUiLanguage, setAppUiLanguage } = useUserPreferences();
  const [selectedAppLang, setSelectedAppLang] = useState<string>(appUiLanguage || currentUiLang);
  const [loading, setLoading] = useState(false);
  const [initializing, setInitializing] = useState(true);

  // Load stored UI language (if any)
  useEffect(() => {
    (async () => {
      try {
        // Prefer context state (already loaded & synced). Fallback to storage.
        if (appUiLanguage) {
          setSelectedAppLang(appUiLanguage);
        } else {
          const stored = await AsyncStorage.getItem(APP_UI_LANGUAGE_KEY);
          if (stored) setSelectedAppLang(stored);
          else setSelectedAppLang(currentUiLang);
        }
      } catch (e) {
        setSelectedAppLang(currentUiLang);
      } finally {
        setInitializing(false);
        trackScreenView('AppLanguage', {
          current_ui_lang: currentUiLang,
        }).catch(() => {});
      }
    })();
  }, [currentUiLang, appUiLanguage]);

  const toggleSelection = (code: string) => setSelectedAppLang(code);

  const handleApply = async () => {
    if (!selectedAppLang) return;
    setLoading(true);
    const prev = i18n.language;
    try {
      // Persist via context (includes backend call)
      await setAppUiLanguage(selectedAppLang);
      await i18n.changeLanguage(selectedAppLang);
      await AsyncStorage.setItem(APP_UI_LANGUAGE_KEY, selectedAppLang);
      await trackEvent('app_language_changed', {
        previous: prev,
        next: selectedAppLang,
        from_settings: fromSettings,
      });
      navigation.goBack();
    } catch (err) {
      console.error('[AppLanguageScreen] Failed to change language', err);
    } finally {
      setLoading(false);
    }
  };

  if (initializing) {
    return (
      <View
        style={{
          flex: 1,
          backgroundColor: colors.background.primary,
          justifyContent: 'center',
          alignItems: 'center',
        }}
      >
        <ActivityIndicator size="large" color="#007AFF" />
        <GlobalText style={[typography.bodyText, { marginTop: 16, color: colors.text.muted }]}>
          {t('select_language_screen.loading')}
        </GlobalText>
      </View>
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: colors.background.secondary, paddingHorizontal: 34 }}>
      <ScrollView style={{ marginTop: 30 }} showsVerticalScrollIndicator={false}>
        <View style={{ alignItems: 'center', marginBottom: 32 }}>
          <GlobeIcon width={59} height={59} />
          <GlobalText style={[typography.heading1, { marginTop: 16, color: colors.text.primary }]}>
            {t('app_language_screen.title', 'App Language')}
          </GlobalText>
          <GlobalText
            style={[
              typography.bodyText,
              {
                textAlign: 'center',
                marginTop: 18,
                paddingHorizontal: 16,
                color: colors.text.primary,
              },
            ]}
          >
            {t(
              'app_language_screen.description',
              'Choose your interface language (subtitles & audio remain separate).'
            )}
          </GlobalText>
        </View>

        <View
          style={{
            flexDirection: 'row',
            flexWrap: 'wrap',
            justifyContent: 'space-between',
            marginTop: 50,
          }}
        >
          {languages.map((lang) => {
            const isSelected = selectedAppLang === lang.code;
            return (
              <TouchableOpacity
                key={lang.code}
                onPress={() => toggleSelection(lang.code)}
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
                    style={{ flex: 1, justifyContent: 'flex-end', padding: 10 }}
                    imageStyle={{ borderRadius: 12 }}
                  >
                    <View>
                      <GlobalText style={typography.bodyText}>{lang.name}</GlobalText>
                      <GlobalText style={[typography.smallText, { color: '#ddd' }]}>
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

      <View
        style={{
          paddingBottom: 24,
          backgroundColor: colors.background.secondary,
          marginBottom: 50,
        }}
      >
        <StyledSolidButton
          title={t('app_language_screen.apply', 'Apply')}
          onPress={handleApply}
          loading={loading}
          disabled={!selectedAppLang || selectedAppLang === currentUiLang}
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
          <GlobalText style={[typography.smallText, { color: colors.text.muted, fontSize: 12 }]}>
            {t(
              'app_language_screen.info_note',
              'This changes app menus & labels. Audio language is managed separately.'
            )}
          </GlobalText>
        </View>
      </View>
    </View>
  );
}
