import React from 'react';
import { View, TouchableOpacity } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import GlobalText from '../common/GlobalText';
import BottomSheet from '../common/BottomSheet';
import * as Haptics from 'expo-haptics';
import { useTranslation } from 'react-i18next';

// Custom SVG icons
import AudioIcon from '@assets/videoPlayer/SettingsDrawerIcons/audio-icon.svg';
import HdVideoIcon from '@assets/videoPlayer/SettingsDrawerIcons/hd-video-Icon.svg';
import PlaybackSpeedIcon from '@assets/videoPlayer/SettingsDrawerIcons/playback-speed-Icon.svg';
import RightArrowIcon from '@assets/videoPlayer/SettingsDrawerIcons/rightArrowIcon.svg';
import { typography } from 'theme/typography';
import { getQualityDisplayLabel } from '../../utils/qualityBandwidthUtils';
import { useTheme } from '../../contexts/ThemeContext';

type Props = {
  visible: boolean;
  onClose: () => void;
  onLanguagePress: () => void;
  onSpeedPress: () => void;
  onQualityPress: () => void;
  onCaptionPress?: () => void;
  playbackSpeed: number;
  selectedLanguage: string;
  selectedQuality: string;
  captionsEnabled?: boolean;
  hideLanguage?: boolean;
  zoomToFill?: boolean;
  onZoomToggle?: () => void;
};

const SettingsModal: React.FC<Props> = ({
  visible,
  onClose,
  onLanguagePress,
  onSpeedPress,
  onQualityPress,
  onCaptionPress,
  playbackSpeed,
  selectedLanguage,
  selectedQuality,
  captionsEnabled = false,
  hideLanguage = false,
  zoomToFill = false,
  onZoomToggle,
}) => {
  const { t } = useTranslation();
  const { colors } = useTheme();

  return (
    <BottomSheet
      visible={visible}
      onClose={onClose}
      height={hideLanguage ? 340 : 410}
      containerStyle={{ padding: 16 }}
    >
      {/* Header */}
      <GlobalText style={[typography.heading2, { color: colors.text.primary }]}>
        {t('settings_modal.title')}
      </GlobalText>

      {/* Audio Language */}
      {!hideLanguage && (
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
            onLanguagePress();
          }}
          accessibilityRole="button"
          accessibilityLabel={t('settings_modal.audio_language_accessibility', {
            language: selectedLanguage,
          })}
          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
          activeOpacity={0.7}
        >
          <AudioIcon width={22} height={22} style={{ marginRight: 12 }} />
          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
            <GlobalText style={[typography.bodyText, { color: colors.text.muted }]}>
              {t('settings_modal.audio_language')}:
            </GlobalText>
            <GlobalText
              style={[
                typography.bodyText,
                { marginLeft: 6, color: colors.text.muted, fontWeight: 'bold' },
              ]}
            >
              {selectedLanguage}
            </GlobalText>
          </View>
          <RightArrowIcon width={22} height={22} style={{ marginLeft: 'auto' }} />
        </TouchableOpacity>
      )}

      {/* Video Quality */}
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
          onQualityPress();
        }}
        accessibilityRole="button"
        accessibilityLabel={t('settings_modal.video_quality_accessibility', {
          quality: getQualityDisplayLabel(selectedQuality),
        })}
        hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
        activeOpacity={0.7}
      >
        <HdVideoIcon width={22} height={22} style={{ marginRight: 12 }} />
        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
          <GlobalText style={[typography.bodyText, { color: colors.text.muted }]}>
            {t('settings_modal.video_quality')}:
          </GlobalText>
          <GlobalText
            style={[
              typography.bodyText,
              { marginLeft: 6, color: colors.text.muted, fontWeight: 'bold' },
            ]}
          >
            {getQualityDisplayLabel(selectedQuality)}
          </GlobalText>
        </View>
        <RightArrowIcon width={22} height={22} style={{ marginLeft: 'auto' }} />
      </TouchableOpacity>

      {/* Playback Speed */}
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
          onSpeedPress();
        }}
        accessibilityRole="button"
        accessibilityLabel={t('settings_modal.playback_speed_accessibility', {
          speed: playbackSpeed.toFixed(1),
        })}
        hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
        activeOpacity={0.7}
      >
        <PlaybackSpeedIcon width={22} height={22} style={{ marginRight: 12 }} />
        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
          <GlobalText style={[typography.bodyText, { color: colors.text.muted }]}>
            {t('settings_modal.playback_speed')}:
          </GlobalText>
          <GlobalText
            style={[
              typography.bodyText,
              { marginLeft: 6, color: colors.text.muted, fontWeight: 'bold' },
            ]}
          >
            {playbackSpeed.toFixed(1)}x
          </GlobalText>
        </View>
        <RightArrowIcon width={20} height={20} style={{ marginLeft: 'auto' }} />
      </TouchableOpacity>

      {/* Subtitles / Captions */}
      {onCaptionPress && (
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
            onCaptionPress();
          }}
          accessibilityRole="button"
          accessibilityLabel={t('settings_modal.subtitles_accessibility', {
            status: captionsEnabled ? 'On' : 'Off',
          })}
          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
          activeOpacity={0.7}
        >
          <MaterialCommunityIcons
            name="subtitles-outline"
            size={22}
            color={colors.text.muted}
            style={{ marginRight: 12 }}
          />
          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
            <GlobalText style={[typography.bodyText, { color: colors.text.muted }]}>
              {t('settings_modal.subtitles', 'Subtitles')}:
            </GlobalText>
            <GlobalText
              style={[
                typography.bodyText,
                { marginLeft: 6, color: colors.text.muted, fontWeight: 'bold' },
              ]}
            >
              {captionsEnabled
                ? t('settings_modal.subtitles_on', 'On')
                : t('settings_modal.subtitles_off', 'Off')}
            </GlobalText>
          </View>
          <RightArrowIcon width={22} height={22} style={{ marginLeft: 'auto' }} />
        </TouchableOpacity>
      )}

      {/* Zoom Mode */}
      {onZoomToggle && (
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
            onZoomToggle();
          }}
          accessibilityRole="button"
          accessibilityLabel={t('settings_modal.zoom_mode_accessibility', {
            mode: zoomToFill
              ? t('settings_modal.zoom_fill', 'Fill')
              : t('settings_modal.zoom_fit', 'Fit'),
          })}
          hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
          activeOpacity={0.7}
        >
          <MaterialCommunityIcons
            name={zoomToFill ? 'arrow-collapse-all' : 'arrow-expand-all'}
            size={22}
            color={colors.text.muted}
            style={{ marginRight: 12 }}
          />
          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
            <GlobalText style={[typography.bodyText, { color: colors.text.muted }]}>
              {t('settings_modal.zoom_mode', 'Zoom')}:
            </GlobalText>
            <GlobalText
              style={[
                typography.bodyText,
                { marginLeft: 6, color: colors.text.muted, fontWeight: 'bold' },
              ]}
            >
              {zoomToFill
                ? t('settings_modal.zoom_fill', 'Fill')
                : t('settings_modal.zoom_fit', 'Fit')}
            </GlobalText>
          </View>
          <MaterialCommunityIcons
            name={zoomToFill ? 'arrow-collapse-all' : 'arrow-expand-all'}
            size={20}
            color={colors.text.muted}
            style={{ marginLeft: 'auto' }}
          />
        </TouchableOpacity>
      )}
    </BottomSheet>
  );
};

export default SettingsModal;
