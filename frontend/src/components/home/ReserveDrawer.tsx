import React from 'react';
import { View, Image, StyleSheet } from 'react-native';
import GlobalText from '../common/GlobalText';
import Modal from 'react-native-modal';
import StyledSolidButton from '../StyledSolidButton';
import { typography } from '../../theme/typography';
import LockIcon from '@assets/homeScreen/ComingSoonLock.svg';
import TeamIcon from '@assets/homeScreen/Team.svg';
import { useTranslation } from 'react-i18next';
import { useTheme } from '../../contexts/ThemeContext';

interface ReserveDrawerProps {
  visible: boolean;
  onClose: () => void;
  onReserve: () => void;
  onWatchTrailer: () => void;
  isReserved?: boolean;
  show: {
    title: string;
    genre: string;
    posterUrl: string;
    description: string;
    episodesCount: number;
    reservedCount: number;
  };
}

const ReserveDrawer: React.FC<ReserveDrawerProps> = ({
  visible,
  onClose,
  onReserve,
  onWatchTrailer,
  isReserved = false,
  show,
}) => {
  const { t } = useTranslation();
  const { colors } = useTheme();
  return (
    <Modal
      isVisible={visible}
      onBackdropPress={onClose}
      onBackButtonPress={onClose}
      onSwipeComplete={onClose}
      swipeDirection={['down']}
      backdropOpacity={0.5}
      animationInTiming={500}
      animationOutTiming={500}
      style={{ justifyContent: 'flex-end', margin: 0 }}
      accessibilityLabel={t('reserve_drawer.accessibility_label')}
    >
      <View style={[styles.drawer, { backgroundColor: colors.background.secondary }]}>
        {/* Drag indicator */}
        <View style={[styles.dragIndicator, { backgroundColor: colors.border.primary }]} />
        <View style={{ flexDirection: 'row' }}>
          <Image source={{ uri: show.posterUrl }} style={styles.poster} resizeMode="cover" />
          <View style={{ flex: 1, marginLeft: 12 }}>
            <GlobalText style={[typography.heading2, { color: colors.text.primary }]}>
              {show.title}
            </GlobalText>
            <GlobalText
              style={[typography.smallText, { marginTop: 2, color: colors.text.secondary }]}
            >
              {show.genre}
            </GlobalText>
            <View style={[styles.episodesBadge, { backgroundColor: colors.background.card }]}>
              <GlobalText style={[typography.smallText, { color: colors.text.muted }]}>
                {t('reserve_drawer.episodes', { count: show.episodesCount })}
              </GlobalText>
            </View>
          </View>
        </View>
        <View style={styles.row}>
          <View style={{ flexDirection: 'row', alignItems: 'center', flex: 1 }}>
            <LockIcon height={16} width={16} color={colors.text.primary} />
            <GlobalText style={[typography.bodyText, { color: colors.text.primary }]}>
              {t('reserve_drawer.coming_soon')}
            </GlobalText>
          </View>
          <View style={{ flexDirection: 'row', alignItems: 'center' }}>
            <TeamIcon height={20} width={20} color={colors.text.primary} />
            <GlobalText style={[typography.bodyText, { color: colors.text.primary }]}>
              {t('reserve_drawer.reserved', { count: show.reservedCount })}
            </GlobalText>
          </View>
        </View>
        <View style={styles.buttonRow}>
          <StyledSolidButton
            title={t('reserve_drawer.watch_trailer_button')}
            onPress={onWatchTrailer}
            style={{
              flex: 1,
              marginRight: 8,
              backgroundColor: colors.button.secondaryBackground,
              width: '50%',
            }}
            textStyle={{ color: colors.button.secondaryText }}
          />
          <StyledSolidButton
            title={
              isReserved ? t('reserve_drawer.unreserve_button') : t('reserve_drawer.reserve_button')
            }
            onPress={onReserve}
            style={{ flex: 1, width: '50%' }}
          />
        </View>
        <GlobalText style={[typography.smallText, { marginTop: 16, color: colors.text.secondary }]}>
          {show.description}
        </GlobalText>
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  drawer: {
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    padding: 20,
    minHeight: 340,
    width: '100%',
  },
  dragIndicator: {
    alignSelf: 'center',
    width: 40,
    height: 4,
    borderRadius: 2,
    marginBottom: 10,
  },
  poster: {
    width: 80,
    height: 110,
    borderRadius: 8,
  },
  episodesBadge: {
    marginTop: 8,
    borderRadius: 4,
    paddingHorizontal: 8,
    paddingVertical: 2,
    alignSelf: 'flex-start',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 18,
  },
  buttonRow: {
    flexDirection: 'row',
    marginTop: 18,
  },
});

export default ReserveDrawer;
