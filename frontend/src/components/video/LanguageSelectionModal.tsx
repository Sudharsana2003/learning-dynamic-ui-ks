import React from 'react';
import { View, TouchableOpacity, FlatList } from 'react-native';
import GlobalText from '../common/GlobalText';
import BottomSheet from '../common/BottomSheet';
import * as Haptics from 'expo-haptics';
import AudioIcon from '@assets/videoPlayer/audioIcon-White.svg';
import SelectedTickIcon from '@assets/videoPlayer/SettingsDrawerIcons/Selected tick-icon.svg';
import { typography } from 'theme/typography';
import { useTranslation } from 'react-i18next';
import { useTheme } from '../../contexts/ThemeContext';

type LanguageItem = {
  code: string;
  native: string;
  english: string;
};

type Props = {
  visible: boolean;
  onClose: () => void;
  languages: LanguageItem[];
  selectedLanguage: string;
  onSelectLanguage: (lang: string) => void;
};

const LanguageSelectionModal: React.FC<Props> = ({
  visible,
  onClose,
  languages,
  selectedLanguage,
  onSelectLanguage,
}) => {
  const { t } = useTranslation();
  const { colors } = useTheme();

  return (
    <BottomSheet
      visible={visible}
      onClose={onClose}
      height={350}
      containerStyle={{ padding: 16, paddingBottom: 30 }}
    >
      {/* Title with icon */}
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          marginBottom: 15,
        }}
      >
        <AudioIcon width={22} height={22} style={{ marginRight: 8 }} color={colors.icon.primary} />
        <GlobalText style={[typography.heading2, { color: colors.text.primary }]}>
          {t('language_selection_modal.title')}
        </GlobalText>
      </View>

      {/* Language list */}
      <FlatList
        data={languages}
        keyExtractor={(item) => item.code}
        renderItem={({ item }) => {
          const isSelected = selectedLanguage === item.code;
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
              onPress={() => {
                if (item.code) {
                  Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
                  onSelectLanguage(item.code);
                }
              }}
              activeOpacity={0.7}
              accessibilityRole="button"
              accessibilityLabel={`Select language ${item.native}`}
            >
              {/* Tick column — fixed width */}
              <View style={{ width: 24, alignItems: 'center', marginRight: 8 }}>
                {isSelected ? (
                  <SelectedTickIcon width={20} height={20} color={colors.ui.accent} />
                ) : null}
              </View>

              <GlobalText
                style={[
                  typography.bodyText,
                  { color: colors.text.muted },
                  isSelected && { fontFamily: 'Roboto_400', color: colors.text.primary },
                ]}
              >
                {item.native} - {item.english}
              </GlobalText>
            </TouchableOpacity>
          );
        }}
      />
    </BottomSheet>
  );
};

export default LanguageSelectionModal;
