import React from 'react';
import { View, StyleSheet, Image, Pressable } from 'react-native';
import GlobalText from '../common/GlobalText';
import { LinearGradient } from 'expo-linear-gradient';
import * as Haptics from 'expo-haptics';
import { Show } from '../../types/types';
import { typography, createResponsiveTextStyle, cardTypography } from 'theme/typography';
import { getResponsiveCardDimensions, scaleSize } from '../../utils/responsiveUtils';
import ReserveIcon from '@assets/homeScreen/ReserveButton.svg';
import { useTheme } from '../../contexts/ThemeContext';
import { useTranslation } from 'react-i18next';

type Variant = 'default' | 'comingSoon' | 'wide' | 'small';

type Props = {
  show: Show;
  onPress?: () => void; // ignored for comingSoon
  variant?: Variant;
  onReservePress?: () => void;
  showReserveButton?: boolean;
  containerStyle?: object;
};

// Legacy fixed sizes (kept for compatibility)
const LEGACY_SIZES = {
  default: { W: 133, H: 272, IMAGE_H: 191, GAP: 10 },
  comingSoon: { W: 133, H: 272, IMAGE_H: 191, GAP: 10 },
  wide: { W: 208, H: 253, IMAGE_H: 130, GAP: 10 },
  small: { W: 100, H: 205, IMAGE_H: 145, GAP: 8 },
} as const;

// New responsive card metrics - automatically scales with screen size
export const cardMetrics = (variant: Variant = 'default') => getResponsiveCardDimensions(variant);

const ShowCard = React.memo(function ShowCard({
  show,
  onPress,
  variant = 'default',
  onReservePress,
  showReserveButton = false,
  containerStyle,
}: Props) {
  const { W, H, IMAGE_H } = cardMetrics(variant);
  const { colors } = useTheme();
  const { t } = useTranslation();
  const shouldShowReserve = showReserveButton || variant === 'comingSoon';

  return (
    <Pressable
      style={[styles.card, { width: W, ...(variant !== 'wide' && { height: H }) }, containerStyle]}
      onPress={() => {
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
        const handler = shouldShowReserve ? onReservePress : onPress;
        handler?.();
      }}
    >
      <View style={[styles.imageWrap, { height: IMAGE_H }]}>
        {show.thumbnail && (
          <Image source={{ uri: show.thumbnail }} style={styles.image} resizeMode="cover" />
        )}
        {/* Top-left genre tag*/}
        {show.genre?.tag_image && (
          <View style={styles.genreTag}>
            <Image
              source={{ uri: show.genre.tag_image }}
              width={scaleSize(40)}
              height={scaleSize(40)}
              resizeMode="cover"
            />
          </View>
        )}
        {shouldShowReserve && (
          <Pressable
            onPress={() => {
              Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
              onReservePress?.();
            }}
            style={[styles.reservePillContainer]}
          >
            <LinearGradient colors={['#C2C2C2', '#8C8C8CE5']} style={styles.reservePill}>
              <ReserveIcon width={scaleSize(14)} height={scaleSize(14)} />
              <GlobalText style={[createResponsiveTextStyle(12), { marginLeft: scaleSize(6) }]}>
                {show?.is_reserved
                  ? t('home_screen.reserved_alert_title')
                  : t('reserve_drawer.reserve_button')}
              </GlobalText>
            </LinearGradient>
          </Pressable>
        )}
      </View>

      <GlobalText style={[styles.title, { color: colors.text.primary }]} numberOfLines={2}>
        {show?.title}
      </GlobalText>
      <GlobalText
        style={[
          createResponsiveTextStyle(14, {
            fontFamily: 'Roboto_400Regular',
          }),
          styles.genre,
          { color: colors.text.muted },
        ]}
        numberOfLines={1}
      >
        {show?.genre?.name}
      </GlobalText>
    </Pressable>
  );
});

const styles = StyleSheet.create({
  card: { marginRight: scaleSize(12) },
  imageWrap: { borderRadius: scaleSize(8), overflow: 'hidden' },
  image: { width: '100%', height: '100%' },
  title: {
    marginTop: scaleSize(6),
    ...cardTypography.showTitle,
    marginBottom: scaleSize(2),
  },
  genre: {
    ...cardTypography.genreText,
    marginTop: scaleSize(2),
  },

  reservePillContainer: {
    position: 'absolute',
    bottom: scaleSize(8),
    left: '50%',
    transform: [{ translateX: -50 }], // Center the button properly
  },
  reservePill: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: scaleSize(10),
    paddingVertical: scaleSize(4),
    borderRadius: scaleSize(12),
  },
  genreTag: {
    position: 'absolute',
    top: 0,
    left: 0,
    zIndex: 10,
    overflow: 'hidden',
  },
});

export default ShowCard;
