import React from 'react';
import { View, Text, TouchableOpacity, FlatList } from 'react-native';
import * as Haptics from 'expo-haptics';
import HDVideoIconWhite from '@assets/videoPlayer/SettingsDrawerIcons/hd-video-icon-white.svg';
import TickIcon from '@assets/videoPlayer/SettingsDrawerIcons/Selected tick-icon.svg';
import BottomSheet from '../common/BottomSheet';
import { typography } from 'theme/typography';
import { useTranslation } from 'react-i18next';
import { getQualityDisplayLabel } from '../../utils/qualityBandwidthUtils';
import { useTheme } from '../../contexts/ThemeContext';

type Props = {
  visible: boolean;
  onClose: () => void;
  qualities: string[];
  selectedQuality: string;
  onSelectQuality: (quality: string) => void;
};

const QualitySelectionModal: React.FC<Props> = ({
  visible,
  onClose,
  qualities,
  selectedQuality,
  onSelectQuality,
}) => {
  const { t } = useTranslation();
  const { colors } = useTheme();

  return (
    <BottomSheet
      visible={visible}
      onClose={onClose}
      height={350}
      containerStyle={{ padding: 16, paddingBottom: 30 }}
      backgroundColor={colors.background.secondary}
    >
      {/* Header */}
      <View
        style={{
          flexDirection: 'row',
          alignItems: 'center',
          marginBottom: 20,
        }}
      >
        <HDVideoIconWhite width={24} height={24} color={colors.icon.primary} />
        <Text
          style={{
            ...typography.heading2,
            color: colors.text.primary,
            marginLeft: 12,
            flex: 1,
          }}
        >
          {t('quality_selection_modal.title')}
        </Text>
      </View>

      {/* Quality Options */}
      <FlatList
        data={qualities}
        keyExtractor={(item) => item}
        renderItem={({ item }) => {
          const isSelected = item === selectedQuality;
          return (
            <TouchableOpacity
              onPress={() => {
                Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
                onSelectQuality(item);
              }}
              style={{
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'space-between',
                paddingVertical: 16,
                paddingHorizontal: 8,
              }}
            >
              <Text
                style={{
                  ...typography.bodyText,
                  color: isSelected ? colors.text.primary : colors.text.muted,
                  fontWeight: isSelected ? '600' : '400',
                }}
              >
                {getQualityDisplayLabel(item)}
              </Text>
              {isSelected && <TickIcon width={20} height={20} color={colors.ui.accent} />}
            </TouchableOpacity>
          );
        }}
      />
    </BottomSheet>
  );
};

export default QualitySelectionModal;
