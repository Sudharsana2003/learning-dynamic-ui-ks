import React from 'react';
import { View, TouchableOpacity, ScrollView, StyleSheet, Pressable, Modal } from 'react-native';
import GlobalText from '../common/GlobalText';
import { typography } from 'theme/typography';
import { useTheme } from '../../contexts/ThemeContext';
import { Season } from '../../types/episode';

type Props = {
  visible: boolean;
  onClose: () => void;
  seasons: Season[];
  selectedSeasonNumber: number;
  onSelectSeason: (seasonNumber: number) => void;
};

const SeasonPickerModal: React.FC<Props> = ({
  visible,
  onClose,
  seasons,
  selectedSeasonNumber,
  onSelectSeason,
}) => {
  const { colors } = useTheme();

  const handleSelectSeason = (seasonNumber: number) => {
    onSelectSeason(seasonNumber);
    onClose();
  };

  return (
    <Modal
      transparent
      visible={visible}
      animationType="fade"
      onRequestClose={onClose}
      statusBarTranslucent
    >
      <View style={styles.overlay}>
        <Pressable style={styles.backdrop} onPress={onClose} />

        <View style={[styles.container, { backgroundColor: colors.background.secondary }]}>
          <View style={[styles.dragHandle, { backgroundColor: colors.background.tertiary }]} />

          <View style={styles.header}>
            <GlobalText
              style={[
                typography.heading2,
                { color: colors.text.primary, fontSize: 20, fontWeight: '600' },
              ]}
            >
              Seasons
            </GlobalText>
            <TouchableOpacity onPress={onClose} style={styles.closeButton}>
              <GlobalText style={[styles.closeText, { color: colors.text.primary }]}>✕</GlobalText>
            </TouchableOpacity>
          </View>

          <ScrollView showsVerticalScrollIndicator={false}>
            {seasons.map((season) => (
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
                      fontWeight: season.season_number === selectedSeasonNumber ? '400' : '400',
                      color:
                        season.season_number === selectedSeasonNumber
                          ? colors.ui.accent
                          : colors.text.primary,
                    },
                  ]}
                >
                  {season.season_title}
                </GlobalText>
              </TouchableOpacity>
            ))}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    justifyContent: 'flex-end',
    backgroundColor: 'rgba(0, 0, 0, 0.7)',
  },
  backdrop: {
    ...StyleSheet.absoluteFillObject,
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
  seasonItem: {
    paddingVertical: 16,
  },
});

export default SeasonPickerModal;
