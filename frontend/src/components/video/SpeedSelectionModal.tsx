import React from 'react';
import { View, TouchableOpacity, FlatList } from 'react-native';
import GlobalText from '../common/GlobalText';
import BottomSheet from '../common/BottomSheet';
import * as Haptics from 'expo-haptics';
import TickIcon from '@assets/videoPlayer/SettingsDrawerIcons/Selected tick-icon.svg';
import PlaybackSpeedIconWhite from '@assets/videoPlayer/SettingsDrawerIcons/playback-speed-icon-white.svg';
import { typography } from 'theme/typography';
import { useTranslation } from 'react-i18next';
import { useTheme } from '../../contexts/ThemeContext';

type Props = {
  visible: boolean;
  onClose: () => void;
  speeds: number[];
  selectedSpeed: number;
  onSelectSpeed: (speed: number) => void;
};

const SpeedSelectionModal: React.FC<Props> = ({
  visible,
  onClose,
  speeds,
  selectedSpeed,
  onSelectSpeed,
}) => {
  const { colors } = useTheme();
  const { t } = useTranslation();

  return (
    <BottomSheet visible={visible} onClose={onClose} height={350}>
      {/* Header */}
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          marginBottom: 20,
        }}
      >
        <PlaybackSpeedIconWhite
          width={22}
          height={22}
          style={{ marginRight: 8 }}
          color={colors.icon.primary}
        />
        <GlobalText style={[typography.heading2, { color: colors.text.primary }]}>
          {t('settings_modal.playback_speed')}
        </GlobalText>
      </View>

      {/* Speed options */}
      <FlatList
        data={speeds}
        keyExtractor={(item) => item.toString()}
        renderItem={({ item }) => {
          const isSelected = item === selectedSpeed;
          return (
            <TouchableOpacity
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                paddingVertical: 14,
                paddingHorizontal: 8,
                borderRadius: 8,
                backgroundColor: isSelected ? 'rgba(255, 255, 255, 0.1)' : 'transparent',
              }}
              onPress={() => {
                Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
                onSelectSpeed(item);
              }}
              activeOpacity={0.7}
              accessibilityRole="button"
              accessibilityLabel={t('settings_modal.playback_speed_accessibility', {
                speed: item.toFixed(1),
              })}
            >
              {isSelected ? (
                <TickIcon
                  width={20}
                  height={20}
                  style={{ marginRight: 8 }}
                  color={colors.ui.accent}
                />
              ) : (
                <View style={{ width: 20, marginRight: 10 }} />
              )}
              <GlobalText
                style={[
                  typography.bodyText,
                  { color: colors.text.muted },
                  isSelected && { fontWeight: 'bold', color: colors.text.primary },
                ]}
              >
                {item}x
              </GlobalText>
            </TouchableOpacity>
          );
        }}
      />
    </BottomSheet>
  );
};

export default SpeedSelectionModal;
