import React, { useRef } from 'react';
import { View, TouchableOpacity, FlatList, Animated } from 'react-native';
import GlobalText from '../common/GlobalText';
import Modal from 'react-native-modal';
import * as Haptics from 'expo-haptics';
import GlobeIcon from '@assets/settingsPage/globe.svg';
import SelectedTickIcon from '@assets/videoPlayer/SettingsDrawerIcons/Selected tick-icon.svg';
import { typography } from 'theme/typography';
import { useTranslation } from 'react-i18next';
import { useTheme } from '@/contexts/ThemeContext';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

type LanguageItem = {
  code: string;
  name: string;
  native_name: string;
  is_translation_supported: boolean;
};

type Props = {
  visible: boolean;
  onClose: () => void;
  languages: LanguageItem[];
  selectedLanguage: string | null; // null means system default
  onSelectLanguage: (code: string | null) => void;
  systemDefaultDisplayName: string; // e.g., "System Default (English)"
};

const AppLanguageSelectionModal: React.FC<Props> = ({
  visible,
  onClose,
  languages,
  selectedLanguage,
  onSelectLanguage,
  systemDefaultDisplayName,
}) => {
  const { t } = useTranslation();
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const bounceAnim = useRef(new Animated.Value(0)).current;

  const handleSwipeMove = (_percentageShown: number, gestureState?: any) => {
    if (gestureState && gestureState.dy < -20) {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
      Animated.sequence([
        Animated.spring(bounceAnim, {
          toValue: -15,
          useNativeDriver: true,
          tension: 300,
          friction: 10,
        }),
        Animated.spring(bounceAnim, {
          toValue: 0,
          useNativeDriver: true,
          tension: 300,
          friction: 10,
        }),
      ]).start();
    }
  };

  const handleSelect = (code: string | null) => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
    onSelectLanguage(code);
    setTimeout(() => onClose(), 300); // Close after selection
  };

  // Prepare data with system default as first option
  const dataWithSystemDefault = [
    {
      code: 'system_default',
      name: systemDefaultDisplayName,
      native_name: '',
      is_translation_supported: true,
    },
    ...languages.filter((l) => l.is_translation_supported),
  ];

  return (
    <Modal
      onSwipeComplete={() => {
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
        onClose();
      }}
      backdropOpacity={0.5}
      animationInTiming={300}
      animationOutTiming={250}
      animationIn="slideInUp"
      animationOut="slideOutDown"
      isVisible={visible}
      onBackdropPress={() => {
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
        onClose();
      }}
      onBackButtonPress={() => {
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
        onClose();
      }}
      onSwipeStart={() => {
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
      }}
      onSwipeMove={handleSwipeMove}
      onModalShow={() => {
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
      }}
      swipeDirection={['down']}
      swipeThreshold={50}
      style={{ justifyContent: 'flex-end', margin: 0, zIndex: 1000 }}
      accessibilityLabel="App language selection modal"
      useNativeDriver={true}
      hideModalContentWhileAnimating={true}
      propagateSwipe={false}
    >
      <Animated.View
        style={[
          {
            backgroundColor: colors.background.card,
            borderTopLeftRadius: 20,
            borderTopRightRadius: 20,
            padding: 16,
            paddingBottom: Math.max(insets.bottom, 16),
            width: '100%',
            maxHeight: '70%',
          },
          { transform: [{ translateY: bounceAnim }] },
        ]}
      >
        {/* Drag indicator */}
        <View
          style={{
            alignSelf: 'center',
            width: 40,
            height: 4,
            borderRadius: 2,
            backgroundColor: colors.border.primary,
            marginBottom: 10,
          }}
        />

        {/* Title with icon */}
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            marginBottom: 15,
          }}
        >
          <GlobeIcon
            width={22}
            height={22}
            style={{ marginRight: 8 }}
            color={colors.text.primary}
          />
          <GlobalText style={[typography.heading2, { color: colors.text.primary }]}>
            {t('app_language_bottom_sheet.title', 'Select App Language')}
          </GlobalText>
        </View>

        {/* Language list */}
        <FlatList
          data={dataWithSystemDefault}
          keyExtractor={(item) => item.code}
          renderItem={({ item }) => {
            const isSystemDefault = item.code === 'system_default';
            const isSelected = isSystemDefault
              ? selectedLanguage === null || selectedLanguage === 'system_default'
              : selectedLanguage === item.code;

            return (
              <TouchableOpacity
                style={{
                  flexDirection: 'row',
                  alignItems: 'center',
                  paddingVertical: 14,
                  paddingHorizontal: 8,
                  borderRadius: 8,
                  backgroundColor: 'transparent',
                }}
                onPress={() => handleSelect(isSystemDefault ? null : item.code)}
                activeOpacity={0.7}
                accessibilityRole="button"
                accessibilityLabel={`Select ${item.name}`}
              >
                {/* Tick column — fixed width */}
                <View style={{ width: 24, alignItems: 'center', marginRight: 8 }}>
                  {isSelected ? (
                    <SelectedTickIcon width={20} height={20} color={colors.text.primary} />
                  ) : null}
                </View>

                <View style={{ flex: 1 }}>
                  <GlobalText
                    style={[
                      typography.bodyText,
                      { color: colors.text.muted },
                      isSelected && {
                        fontFamily: 'Roboto_700Bold',
                        color: colors.text.primary,
                      },
                    ]}
                  >
                    {item.name}
                  </GlobalText>
                </View>
              </TouchableOpacity>
            );
          }}
        />
      </Animated.View>
    </Modal>
  );
};

export default AppLanguageSelectionModal;
