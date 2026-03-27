import React from 'react';
import { View, TouchableOpacity, Switch } from 'react-native';
import GlobalText from '../common/GlobalText';
import BottomSheet from '../common/BottomSheet';
import * as Haptics from 'expo-haptics';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { typography } from 'theme/typography';
import { useTranslation } from 'react-i18next';
import { useTheme } from '../../contexts/ThemeContext';

export type CaptionPosition = 'bottom' | 'lower_middle' | 'middle';
export type CaptionFontSize = 'small' | 'normal' | 'large';

export type CaptionLanguageItem = {
  code: string;
  name: string;
};

export type CaptionSettings = {
  enabled: boolean;
  language: string;
  showBackground: boolean;
  position: CaptionPosition;
  fontSize: CaptionFontSize;
};

const POSITIONS: { key: CaptionPosition; labelKey: string; fallback: string }[] = [
  { key: 'bottom', labelKey: 'caption_settings.position_bottom', fallback: 'Bottom' },
  {
    key: 'lower_middle',
    labelKey: 'caption_settings.position_lower_middle',
    fallback: 'Lower-Middle',
  },
  { key: 'middle', labelKey: 'caption_settings.position_middle', fallback: 'Middle' },
];

const FONT_SIZES: { key: CaptionFontSize; labelKey: string; fallback: string }[] = [
  { key: 'small', labelKey: 'caption_settings.font_small', fallback: 'Small' },
  { key: 'normal', labelKey: 'caption_settings.font_normal', fallback: 'Normal' },
  { key: 'large', labelKey: 'caption_settings.font_large', fallback: 'Large' },
];

type Props = {
  visible: boolean;
  onClose: () => void;
  settings: CaptionSettings;
  languages: CaptionLanguageItem[];
  onSelectLanguage: (code: string) => void;
  onToggleBackground: (show: boolean) => void;
  onSelectPosition: (position: CaptionPosition) => void;
  onSelectFontSize: (size: CaptionFontSize) => void;
};

const CaptionSettingsModal: React.FC<Props> = ({
  visible,
  onClose,
  settings,
  languages,
  onSelectLanguage,
  onToggleBackground,
  onSelectPosition,
  onSelectFontSize,
}) => {
  const { t } = useTranslation();
  const { colors } = useTheme();

  return (
    <BottomSheet visible={visible} onClose={onClose} height={520} containerStyle={{ padding: 16 }}>
      {/* Header */}
      <GlobalText style={[typography.heading2, { color: colors.text.primary }]}>
        {t('caption_settings.title', 'Subtitle Settings')}
      </GlobalText>

      {/* Background */}
      <TouchableOpacity
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          paddingVertical: 16,
          paddingHorizontal: 4,
          minHeight: 48,
        }}
        onPress={() => {
          Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
          onToggleBackground(!settings.showBackground);
        }}
        accessibilityRole="switch"
        accessibilityLabel={t('caption_settings.background', 'Background')}
        hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
        activeOpacity={0.7}
      >
        <MaterialCommunityIcons
          name="rectangle-outline"
          size={22}
          color={colors.text.muted}
          style={{ marginRight: 12 }}
        />
        <View style={{ flexDirection: 'row', alignItems: 'center', flex: 1 }}>
          <GlobalText style={[typography.bodyText, { color: colors.text.muted }]}>
            {t('caption_settings.background', 'Background')}
          </GlobalText>
        </View>
        <Switch
          value={settings.showBackground}
          onValueChange={(val) => {
            Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
            onToggleBackground(val);
          }}
          trackColor={{ false: '#3e3e3e', true: colors.brand.primary }}
          thumbColor="#FFFFFF"
        />
      </TouchableOpacity>

      {/* Language */}
      <View style={{ paddingHorizontal: 4, paddingTop: 8 }}>
        <GlobalText style={[typography.bodyText, { color: colors.text.muted, marginBottom: 10 }]}>
          {t('caption_settings.language_label', 'Language')}
        </GlobalText>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          {languages.map((lang) => {
            const isSelected = settings.language === lang.code;
            return (
              <TouchableOpacity
                key={lang.code}
                style={{
                  flex: 1,
                  paddingVertical: 10,
                  paddingHorizontal: 12,
                  borderRadius: 8,
                  borderWidth: 1.5,
                  borderColor: isSelected ? colors.text.muted : colors.border.primary,
                  backgroundColor: isSelected ? 'rgba(128, 128, 128, 0.15)' : 'transparent',
                  alignItems: 'center',
                }}
                onPress={() => {
                  Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                  onSelectLanguage(lang.code);
                }}
                activeOpacity={0.7}
              >
                <GlobalText
                  style={[
                    typography.smallText,
                    {
                      color: isSelected ? colors.text.primary : colors.text.muted,
                      fontWeight: isSelected ? 'bold' : 'normal',
                    },
                  ]}
                >
                  {lang.name}
                </GlobalText>
              </TouchableOpacity>
            );
          })}
        </View>
      </View>

      {/* Position */}
      <View style={{ paddingHorizontal: 4, paddingTop: 16 }}>
        <GlobalText style={[typography.bodyText, { color: colors.text.muted, marginBottom: 10 }]}>
          {t('caption_settings.position_label', 'Position')}
        </GlobalText>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          {POSITIONS.map((pos) => {
            const isSelected = settings.position === pos.key;
            return (
              <TouchableOpacity
                key={pos.key}
                style={{
                  flex: 1,
                  paddingVertical: 10,
                  paddingHorizontal: 12,
                  borderRadius: 8,
                  borderWidth: 1.5,
                  borderColor: isSelected ? colors.text.muted : colors.border.primary,
                  backgroundColor: isSelected ? 'rgba(128, 128, 128, 0.15)' : 'transparent',
                  alignItems: 'center',
                }}
                onPress={() => {
                  Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                  onSelectPosition(pos.key);
                }}
                activeOpacity={0.7}
              >
                <GlobalText
                  style={[
                    typography.smallText,
                    {
                      color: isSelected ? colors.text.primary : colors.text.muted,
                      fontWeight: isSelected ? 'bold' : 'normal',
                    },
                  ]}
                >
                  {t(pos.labelKey, pos.fallback)}
                </GlobalText>
              </TouchableOpacity>
            );
          })}
        </View>
      </View>

      {/* Font Size */}
      <View style={{ paddingHorizontal: 4, paddingTop: 16 }}>
        <GlobalText style={[typography.bodyText, { color: colors.text.muted, marginBottom: 10 }]}>
          {t('caption_settings.font_size_label', 'Font Size')}
        </GlobalText>
        <View style={{ flexDirection: 'row', gap: 8 }}>
          {FONT_SIZES.map((fs) => {
            const isSelected = settings.fontSize === fs.key;
            return (
              <TouchableOpacity
                key={fs.key}
                style={{
                  flex: 1,
                  paddingVertical: 10,
                  paddingHorizontal: 12,
                  borderRadius: 8,
                  borderWidth: 1.5,
                  borderColor: isSelected ? colors.text.muted : colors.border.primary,
                  backgroundColor: isSelected ? 'rgba(128, 128, 128, 0.15)' : 'transparent',
                  alignItems: 'center',
                }}
                onPress={() => {
                  Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                  onSelectFontSize(fs.key);
                }}
                activeOpacity={0.7}
              >
                <GlobalText
                  style={[
                    typography.smallText,
                    {
                      color: isSelected ? colors.text.primary : colors.text.muted,
                      fontWeight: isSelected ? 'bold' : 'normal',
                    },
                  ]}
                >
                  {t(fs.labelKey, fs.fallback)}
                </GlobalText>
              </TouchableOpacity>
            );
          })}
        </View>
      </View>

      {/* Confirm */}
      <TouchableOpacity
        style={{
          marginTop: 20,
          paddingVertical: 14,
          borderRadius: 10,
          backgroundColor: colors.brand.primary,
          alignItems: 'center',
        }}
        onPress={() => {
          Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
          onClose();
        }}
        activeOpacity={0.7}
      >
        <GlobalText style={[typography.bodyText, { color: '#FFFFFF', fontWeight: 'bold' }]}>
          {t('caption_settings.confirm', 'Confirm')}
        </GlobalText>
      </TouchableOpacity>
    </BottomSheet>
  );
};

export default CaptionSettingsModal;
