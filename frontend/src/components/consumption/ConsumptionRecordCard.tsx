import React from 'react';
import { View, StyleSheet, Image, Pressable } from 'react-native';
import { useTranslation } from 'react-i18next';
import GlobalText from '../common/GlobalText';
import * as Haptics from 'expo-haptics';
import { ConsumptionRecord } from '../../types/types';
import { cardTypography } from 'theme/typography';
import { scaleSize } from '../../utils/responsiveUtils';
import { useTheme } from '../../contexts/ThemeContext';
import { format } from 'date-fns';

type Props = {
  record: ConsumptionRecord;
  onPress: () => void;
};

const ConsumptionRecordCard = React.memo(function ConsumptionRecordCard({
  record,
  onPress,
}: Props) {
  const { t } = useTranslation();
  const { colors } = useTheme();

  const formatDate = (dateString: string) => {
    try {
      const date = new Date(dateString);
      return format(date, 'dd/MM/yyyy h:mm:ss a');
    } catch (error) {
      return dateString;
    }
  };

  const isAdView = record.coins_spent === 0;

  return (
    <Pressable
      style={[styles.card, { backgroundColor: colors.background.secondary }]}
      onPress={() => {
        Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
        onPress();
      }}
    >
      <Image source={{ uri: record.show_thumbnail }} style={styles.thumbnail} resizeMode="cover" />

      <View style={styles.contentContainer}>
        <GlobalText
          style={[cardTypography.showTitle, { color: colors.text.primary }, styles.episodeTitle]}
          numberOfLines={1}
        >
          Episode {record.episode_number}
        </GlobalText>

        <GlobalText
          style={[cardTypography.episodeTitle, { color: colors.text.secondary }, styles.showTitle]}
          numberOfLines={1}
        >
          {record.show_title}
        </GlobalText>

        <GlobalText
          style={[cardTypography.episodeTitle, { color: colors.text.muted }, styles.timestamp]}
          numberOfLines={1}
        >
          {formatDate(record.created_at)}
        </GlobalText>
      </View>

      <View style={styles.coinContainer}>
        {isAdView ? (
          <View style={[styles.adBadge, { backgroundColor: colors.ui.accent }]}>
            <GlobalText
              style={[cardTypography.episodeTitle, { color: colors.text.primary }, styles.adText]}
            >
              AD
            </GlobalText>
          </View>
        ) : (
          <View>
            <GlobalText
              style={[cardTypography.showTitle, { color: colors.text.primary }, styles.coinAmount]}
            >
              -{record.coins_spent}
            </GlobalText>
            <GlobalText
              style={[cardTypography.episodeTitle, { color: colors.text.muted }, styles.coinLabel]}
            >
              {t('profile_screen.coins')}
            </GlobalText>
          </View>
        )}
      </View>
    </Pressable>
  );
});

const styles = StyleSheet.create({
  card: {
    flexDirection: 'row',
    padding: scaleSize(12),
    marginBottom: scaleSize(12),
    borderRadius: scaleSize(12),
    alignItems: 'center',
  },
  thumbnail: {
    width: scaleSize(60),
    height: scaleSize(80),
    borderRadius: scaleSize(8),
  },
  contentContainer: {
    flex: 1,
    marginLeft: scaleSize(12),
    justifyContent: 'center',
  },
  episodeTitle: {
    marginBottom: scaleSize(4),
  },
  showTitle: {
    marginBottom: scaleSize(4),
  },
  timestamp: {
    fontSize: scaleSize(11),
  },
  coinContainer: {
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: scaleSize(12),
  },
  coinAmount: {
    textAlign: 'center',
  },
  coinLabel: {
    fontSize: scaleSize(10),
    textAlign: 'center',
  },
  adBadge: {
    paddingHorizontal: scaleSize(12),
    paddingVertical: scaleSize(6),
    borderRadius: scaleSize(6),
  },
  adText: {
    fontWeight: '600',
  },
});

export default ConsumptionRecordCard;
