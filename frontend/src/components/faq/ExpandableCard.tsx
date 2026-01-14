import React, { useState, useRef } from 'react';
import {
  View,
  StyleSheet,
  Pressable,
  Animated,
  LayoutAnimation,
  Platform,
  UIManager,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import GlobalText from '../common/GlobalText';
import { scaleSize } from '../../utils/responsiveUtils';
import { useTheme } from '../../contexts/ThemeContext';

if (Platform.OS === 'android' && UIManager.setLayoutAnimationEnabledExperimental) {
  UIManager.setLayoutAnimationEnabledExperimental(true);
}

interface ExpandableCardProps {
  question: string;
  answer: string;
  isExpanded?: boolean;
  onToggle?: () => void;
}

const ExpandableCard: React.FC<ExpandableCardProps> = ({
  question,
  answer,
  isExpanded: controlledExpanded,
  onToggle,
}) => {
  const { colors, isDark } = useTheme();
  const [internalExpanded, setInternalExpanded] = useState(false);
  const isExpanded = controlledExpanded ?? internalExpanded;

  const rotateAnim = useRef(new Animated.Value(isExpanded ? 1 : 0)).current;

  const handleToggle = () => {
    LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);

    Animated.timing(rotateAnim, {
      toValue: isExpanded ? 0 : 1,
      duration: 200,
      useNativeDriver: true,
    }).start();

    if (onToggle) {
      onToggle();
    } else {
      setInternalExpanded(!internalExpanded);
    }
  };

  const rotateInterpolate = rotateAnim.interpolate({
    inputRange: [0, 1],
    outputRange: ['0deg', '180deg'],
  });

  // Gradient colors adapt to theme
  const gradientColors: [string, string] = [
    colors.background.primary,
    isDark ? '#3D1A1A' : colors.background.secondary,
  ];

  if (isExpanded) {
    return (
      <View style={styles.expandedWrapper}>
        <Pressable onPress={handleToggle}>
          <LinearGradient
            colors={gradientColors}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 0.2 }}
            style={[styles.container, { borderColor: colors.border.secondary }]}
          >
            <View style={styles.header}>
              <GlobalText style={[styles.question, { color: colors.text.muted }]}>
                {question}
              </GlobalText>
              <Animated.View
                style={[styles.iconContainer, { transform: [{ rotate: rotateInterpolate }] }]}
              >
                <ChevronDownIcon color={colors.text.muted} />
              </Animated.View>
            </View>
          </LinearGradient>
        </Pressable>

        <LinearGradient
          colors={gradientColors}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 0.2 }}
          style={[styles.answerBox, { borderColor: colors.border.secondary }]}
        >
          <GlobalText style={[styles.answer, { color: colors.text.muted }]}>{answer}</GlobalText>
        </LinearGradient>
      </View>
    );
  }

  return (
    <Pressable
      style={[styles.container, { borderColor: colors.border.secondary }]}
      onPress={handleToggle}
    >
      <View style={styles.header}>
        <GlobalText style={[styles.question, { color: colors.text.muted }]} numberOfLines={2}>
          {question}
        </GlobalText>
        <Animated.View
          style={[styles.iconContainer, { transform: [{ rotate: rotateInterpolate }] }]}
        >
          <ChevronDownIcon color={colors.text.muted} />
        </Animated.View>
      </View>
    </Pressable>
  );
};

const ChevronDownIcon = ({ color }: { color: string }) => (
  <View style={styles.chevron}>
    <View style={[styles.chevronLeft, { backgroundColor: color }]} />
    <View style={[styles.chevronRight, { backgroundColor: color }]} />
  </View>
);

const styles = StyleSheet.create({
  expandedWrapper: {
    marginBottom: scaleSize(12),
    gap: scaleSize(8),
  },
  container: {
    borderRadius: scaleSize(8),
    borderWidth: 2,
    paddingHorizontal: scaleSize(16),
    paddingVertical: scaleSize(14),
    marginBottom: scaleSize(12),
    overflow: 'hidden',
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  question: {
    flex: 1,
    fontSize: scaleSize(14),
    fontFamily: 'Roboto_400Regular',
    lineHeight: scaleSize(20),
    marginRight: scaleSize(12),
  },
  iconContainer: {
    width: scaleSize(24),
    height: scaleSize(24),
    justifyContent: 'center',
    alignItems: 'center',
  },
  answerBox: {
    borderRadius: scaleSize(8),
    borderWidth: 2,
    paddingHorizontal: scaleSize(16),
    paddingVertical: scaleSize(14),
    overflow: 'hidden',
  },
  answer: {
    fontSize: scaleSize(14),
    fontFamily: 'Roboto_400Regular',
    lineHeight: scaleSize(21),
  },
  chevron: {
    width: scaleSize(12),
    height: scaleSize(8),
    position: 'relative',
  },
  chevronLeft: {
    position: 'absolute',
    width: scaleSize(8),
    height: scaleSize(2),
    borderRadius: 1,
    transform: [{ rotate: '45deg' }],
    left: 0,
    top: scaleSize(3),
  },
  chevronRight: {
    position: 'absolute',
    width: scaleSize(8),
    height: scaleSize(2),
    borderRadius: 1,
    transform: [{ rotate: '-45deg' }],
    right: 0,
    top: scaleSize(3),
  },
});

export default ExpandableCard;
