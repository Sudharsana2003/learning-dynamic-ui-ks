import React from 'react';
import { View, StyleSheet, Pressable } from 'react-native';
import GlobalText from '../common/GlobalText';
import { typography } from '../../theme/typography';
import { scaleSize } from '../../utils/responsiveUtils';
import RightArrow from '../../assets/profilePage/RightArrow.svg';
import { useTheme } from '../../contexts/ThemeContext';

interface HelpCardProps {
  icon: React.ReactNode;
  title: string;
  subtitle: string;
  onPress: () => void;
}

const HelpCard: React.FC<HelpCardProps> = ({ icon, title, subtitle, onPress }) => {
  const { colors } = useTheme();

  return (
    <Pressable style={[styles.card, { borderColor: colors.border.primary }]} onPress={onPress}>
      <View style={[styles.iconContainer, { backgroundColor: '#ba1737' }]}>{icon}</View>
      <View style={styles.textContainer}>
        <GlobalText style={[typography.bodyText, styles.title, { color: colors.text.primary }]}>
          {title}
        </GlobalText>
        <GlobalText
          style={[typography.smallText, styles.subtitle, { color: colors.border.primary }]}
        >
          {subtitle}
        </GlobalText>
      </View>
      <View style={styles.arrowContainer}>
        <RightArrow width={scaleSize(8)} height={scaleSize(14)} color={colors.text.primary} />
      </View>
    </Pressable>
  );
};

const styles = StyleSheet.create({
  card: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 5,
    borderWidth: 1,
    padding: scaleSize(24),
  },
  iconContainer: {
    width: scaleSize(48),
    height: scaleSize(48),
    borderRadius: 16,
    justifyContent: 'center',
    alignItems: 'center',
  },
  textContainer: {
    flex: 1,
    marginLeft: scaleSize(16),
  },
  title: {
    fontFamily: 'Roboto_500Medium',
    marginBottom: scaleSize(4),
  },
  subtitle: {},
  arrowContainer: {
    paddingLeft: scaleSize(12),
  },
});

export default React.memo(HelpCard);
