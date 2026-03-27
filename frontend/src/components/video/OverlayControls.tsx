import React from 'react';
import { View, TouchableOpacity } from 'react-native';
import GlobalText from '../common/GlobalText';
import * as Haptics from 'expo-haptics';

import SettingsIcon from '@assets/videoPlayer/settings.svg';
import AddToListIcon from '@assets/videoPlayer/AddToList.svg';
import AddToListFilledIcon from '@assets/videoPlayer/AddToListFilledIcon.svg';
import PlaylistIcon from '@assets/videoPlayer/episodPlayIcon.svg';
import ShareIcon from '@assets/videoPlayer/shareIcon.svg';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { typography } from 'theme/typography';
import { useTranslation } from 'react-i18next';
import { scaleSize } from '../../utils/responsiveUtils';
import { useTheme } from '@/contexts/ThemeContext';

const OverlayControls: React.FC<any> = ({
  onSettingsPress,
  onAddToList,
  isInList,
  onShare,
  onEpisodesPress,
  captionsEnabled,
  onCaptionToggle,
}) => {
  const { t } = useTranslation();
  const { colors } = useTheme();

  return (
    <View
      style={{
        position: 'absolute',
        bottom: scaleSize(200),
        right: 10,
        zIndex: 15,
        alignItems: 'center',
      }}
    >
      {/* Settings */}
      <TouchableOpacity
        onPress={() => {
          Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
          onSettingsPress();
        }}
        style={{ marginVertical: 12, alignItems: 'center' }}
      >
        <SettingsIcon width={30} height={30} color="#FFFFFF" />
        <GlobalText
          style={[typography.smallText, { fontSize: 12, marginTop: 4, color: '#FFFFFF' }]}
        >
          {t('overlay_controls.settings')}
        </GlobalText>
      </TouchableOpacity>

      {/* Caption Toggle */}
      {onCaptionToggle && (
        <TouchableOpacity
          onPress={() => {
            Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
            onCaptionToggle();
          }}
          style={{ marginVertical: 12, alignItems: 'center' }}
        >
          <MaterialCommunityIcons
            name={captionsEnabled ? 'subtitles' : 'subtitles-outline'}
            size={30}
            color={captionsEnabled ? colors.brand.primary : '#FFFFFF'}
          />
          <GlobalText
            style={[
              typography.smallText,
              {
                fontSize: 12,
                marginTop: 4,
                color: captionsEnabled ? colors.brand.primaryLight : '#FFFFFF',
              },
            ]}
          >
            {t('overlay_controls.captions', 'Subtitles')}
          </GlobalText>
        </TouchableOpacity>
      )}

      {/* Add to List */}
      <TouchableOpacity
        onPress={() => {
          Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium);
          onAddToList();
        }}
        style={{ marginVertical: 12, alignItems: 'center', zIndex: 20 }}
      >
        {isInList ? (
          <AddToListFilledIcon width={30} height={30} color="#FFFFFF" />
        ) : (
          <AddToListIcon width={30} height={30} color="#FFFFFF" />
        )}
        <GlobalText
          style={[typography.smallText, { fontSize: 12, marginTop: 4, color: '#FFFFFF' }]}
        >
          {isInList ? t('overlay_controls.added') : t('overlay_controls.my_list')}
        </GlobalText>
      </TouchableOpacity>

      {/* Episodes */}
      <TouchableOpacity
        onPress={() => {
          Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
          onEpisodesPress();
        }}
        style={{ marginVertical: 12, alignItems: 'center' }}
      >
        <PlaylistIcon width={30} height={30} color="#FFFFFF" />
        <GlobalText
          style={[typography.smallText, { fontSize: 12, marginTop: 4, color: '#FFFFFF' }]}
        >
          {t('overlay_controls.episodes')}
        </GlobalText>
      </TouchableOpacity>

      {/* Share */}
      <TouchableOpacity
        onPress={() => {
          Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
          onShare();
        }}
        style={{ marginVertical: 12, alignItems: 'center' }}
      >
        <ShareIcon width={30} height={30} color="#FFFFFF" />
        <GlobalText
          style={[typography.smallText, { fontSize: 12, marginTop: 4, color: '#FFFFFF' }]}
        >
          {t('overlay_controls.share')}
        </GlobalText>
      </TouchableOpacity>
    </View>
  );
};

export default OverlayControls;
