import React from 'react';
import { View, TouchableOpacity, ScrollView, StyleSheet, Animated } from 'react-native';
import GlobalText from '../common/GlobalText';
import { typography } from 'theme/typography';
import { useTheme } from '../../contexts/ThemeContext';
import { Season } from '../../types/episode';
import { useTranslation } from 'react-i18next';

type Props = {
  visible: boolean;
  seasons: Season[];
  selectedSeasonNumber: number;
  onSelectSeason: (seasonNumber: number) => void;
  onClose: () => void;
  slideAnim: Animated.Value;
};

const SeasonPickerView: React.FC<Props> = ({
  visible,
  seasons,
  selectedSeasonNumber,
  onSelectSeason,
  onClose,
  slideAnim,
}) => {
  const { colors } = useTheme();
  const { t } = useTranslation();

  const handleSelectSeason = (seasonNumber: number) => {
    onSelectSeason(seasonNumber);
    onClose();
  };

  if (!visible) return null;

  return (
    <View style={styles.overlay}>
      {/* Backdrop */}
      <TouchableOpacity style={styles.backdrop} activeOpacity={1} onPress={onClose} />

      {/* Animated Season Picker Container */}
      <Animated.View
        style={[
          styles.container,
          {
            backgroundColor: colors.background.secondary,
            transform: [{ translateY: slideAnim }],
          },
        ]}
      >
        <View style={[styles.dragHandle, { backgroundColor: colors.background.tertiary }]} />

        <View style={styles.header}>
          <GlobalText
            style={[
              typography.heading2,
              { color: colors.text.primary, fontSize: 20, fontWeight: '600' },
            ]}
          >
            {t('season_picker_view.title', 'Seasons')}
          </GlobalText>
          <TouchableOpacity onPress={onClose} style={styles.closeButton}>
            <GlobalText style={[styles.closeText, { color: colors.text.primary }]}>✕</GlobalText>
          </TouchableOpacity>
        </View>

        <ScrollView showsVerticalScrollIndicator={false} style={styles.scrollView}>
          {seasons.map((season) => {
            const displayTitle = t('season_picker_view.season_number', 'Season {{number}}', {
              number: season.season_number,
            });

            return (
              <TouchableOpacity
                key={season.season_number}
                style={styles.seasonItem}
                onPress={() => handleSelectSeason(season.season_number)}
              >
                <GlobalText
                  style={[
                    typography.bodyText,
                    {
                      fontSize: 16,
                      fontWeight: '400',
                      color:
                        season.season_number === selectedSeasonNumber
                          ? colors.ui.accent
                          : colors.text.primary,
                    },
                  ]}
                >
                  {displayTitle}
                </GlobalText>
              </TouchableOpacity>
            );
          })}
        </ScrollView>
      </Animated.View>
    </View>
  );
};

const styles = StyleSheet.create({
  overlay: {
    ...StyleSheet.absoluteFillObject,
    justifyContent: 'flex-end',
    zIndex: 1000,
  },
  backdrop: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(0, 0, 0, 0.5)',
  },
  container: {
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    paddingHorizontal: 20,
    paddingTop: 12,
    paddingBottom: 40,
    maxHeight: '50%',
  },
  dragHandle: {
    width: 40,
    height: 4,
    borderRadius: 2,
    alignSelf: 'center',
    marginBottom: 24,
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 4,
  },
  closeButton: {
    padding: 8,
  },
  closeText: {
    fontSize: 24,
    lineHeight: 24,
  },
  scrollView: {
    maxHeight: 250,
  },
  seasonItem: {
    paddingVertical: 16,
  },
});

export default SeasonPickerView;
