import React, { useRef, useState } from 'react';
import { Animated } from 'react-native';
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  TouchableOpacity,
  NativeScrollEvent,
  NativeSyntheticEvent,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useTranslation } from 'react-i18next';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { setOnboardingCompleted } from '../utils/onboardingStorage';
import { useTheme } from '../contexts/ThemeContext';

import Obs1 from '../assets/onboarding/obs1.svg';
import Obs2 from '../assets/onboarding/obs2.svg';
import Obs3 from '../assets/onboarding/obs3.svg';

import { scaleSize, scaleFontSize, SCREEN_DIMENSIONS } from '../utils/responsiveUtils';

type SlideKey = 'slide_1' | 'slide_2' | 'slide_3';

type Slide = {
  key: SlideKey;
  Image: React.FC<any>;
};

const SLIDES: Slide[] = [
  { key: 'slide_1', Image: Obs3 },
  { key: 'slide_2', Image: Obs2 },
  { key: 'slide_3', Image: Obs1 },
];

const Subheading: React.FC<{ text: string; width: number; color: string }> = ({
  text,
  width,
  color,
}) => {
  return (
    <View style={{ width }}>
      <Text
        style={{
          fontSize: scaleFontSize(20),
          fontWeight: '400',
          fontFamily: 'Roboto',
          lineHeight: scaleFontSize(28),
          color,
          textAlign: 'center',
        }}
      >
        {text}
      </Text>
    </View>
  );
};

const OnboardingScreen = () => {
  const { colors } = useTheme();
  const { t } = useTranslation();
  const navigation = useNavigation<NativeStackNavigationProp<any>>();
  const flatListRef = useRef<FlatList<Slide>>(null);
  const [index, setIndex] = useState(0);
  const scrollX = useRef(new Animated.Value(0)).current;

  const onScrollEnd = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const newIndex = Math.round(e.nativeEvent.contentOffset.x / SCREEN_DIMENSIONS.width);
    setIndex(newIndex);
  };

  const goNext = () => {
    if (index < SLIDES.length - 1) {
      flatListRef.current?.scrollToIndex({ index: index + 1, animated: true });
    }
  };

  const skip = () => {
    flatListRef.current?.scrollToIndex({ index: SLIDES.length - 1, animated: true });
  };

  const handleGetStarted = async () => {
    await setOnboardingCompleted();
    navigation.replace('LoginPage');
  };

  const styles = createStyles(colors);

  return (
    <SafeAreaView style={styles.container}>
      <Animated.FlatList
        ref={flatListRef}
        data={SLIDES}
        keyExtractor={(item) => item.key}
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        onMomentumScrollEnd={onScrollEnd}
        onScroll={Animated.event([{ nativeEvent: { contentOffset: { x: scrollX } } }], {
          useNativeDriver: false,
        })}
        scrollEventThrottle={16}
        renderItem={({ item }) => {
          const SlideImage = item.Image;
          return (
            <View style={styles.slide}>
              <View style={styles.contentWrapper}>
                {/* Image */}
                <View style={styles.imageWrapper}>
                  <SlideImage
                    width={SCREEN_DIMENSIONS.width - scaleSize(80)}
                    height={scaleSize(SCREEN_DIMENSIONS.height * 0.35)}
                    preserveAspectRatio="xMidYMid meet"
                  />
                </View>

                {/* Text */}
                <View style={styles.textContainer}>
                  <Text style={styles.title}>{t(`onboarding.${item.key}.title`)}</Text>
                  <View style={styles.titleSubtitleGap} />
                  <Subheading
                    text={t(`onboarding.${item.key}.subtitle`)}
                    width={SCREEN_DIMENSIONS.width - scaleSize(80)}
                    color={colors.text.muted}
                  />
                </View>
              </View>
            </View>
          );
        }}
      />

      {/* Worm/Fluid Pagination Dots */}
      <View style={styles.dotsContainer}>
        {SLIDES.map((_, i) => {
          const inputRange = [
            (i - 1) * SCREEN_DIMENSIONS.width,
            i * SCREEN_DIMENSIONS.width,
            (i + 1) * SCREEN_DIMENSIONS.width,
          ];
          const width = scrollX.interpolate({
            inputRange,
            outputRange: [scaleSize(11), scaleSize(46), scaleSize(11)],
            extrapolate: 'clamp',
          });
          const backgroundColor = scrollX.interpolate({
            inputRange,
            outputRange: ['#212121', colors.brand.primary, '#212121'],
            extrapolate: 'clamp',
          });
          return (
            <Animated.View
              key={i}
              style={[
                styles.inactiveDot,
                {
                  width,
                  backgroundColor,
                },
              ]}
            />
          );
        })}
      </View>

      {/* Footer Buttons */}
      <View style={styles.footer}>
        {index < SLIDES.length - 1 ? (
          <>
            <TouchableOpacity style={styles.skipBtn} onPress={skip}>
              <Text style={styles.skipText}>{t('onboarding.skip')}</Text>
            </TouchableOpacity>

            <TouchableOpacity style={styles.nextBtn} onPress={goNext}>
              <Text style={styles.primaryBtnText}>{t('onboarding.next')}</Text>
            </TouchableOpacity>
          </>
        ) : (
          <TouchableOpacity style={styles.getStartedBtn} onPress={handleGetStarted}>
            <Text style={styles.primaryBtnText}>{t('onboarding.get_started')}</Text>
          </TouchableOpacity>
        )}
      </View>
    </SafeAreaView>
  );
};

const PADDING = scaleSize(40);

const createStyles = (colors: any) =>
  StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: colors.background.primary,
    },
    slide: {
      width: SCREEN_DIMENSIONS.width,
      flex: 1,
      paddingHorizontal: PADDING,
      alignItems: 'center',
    },
    contentWrapper: {
      flex: 1,
      alignItems: 'center',
      width: '100%',
      justifyContent: 'flex-start',
    },
    imageWrapper: {
      height: scaleSize(SCREEN_DIMENSIONS.height * 0.35),
      justifyContent: 'center',
      alignItems: 'center',
      marginTop: scaleSize(40),
      flexShrink: 1,
    },
    textContainer: {
      marginBottom: scaleSize(20),
      width: SCREEN_DIMENSIONS.width - scaleSize(80),
      paddingVertical: scaleSize(5),
      flexShrink: 0,
    },
    title: {
      fontSize: scaleFontSize(34),
      fontWeight: '700',
      fontFamily: 'Roboto',
      color: colors.text.primary,
      textAlign: 'center',
      lineHeight: scaleFontSize(40),
      marginTop: scaleSize(60),
      minHeight: scaleFontSize(80),
    },
    titleSubtitleGap: {
      height: scaleSize(20),
    },
    dotsContainer: {
      flexDirection: 'row',
      justifyContent: 'center',
      alignItems: 'center',
      gap: scaleSize(8),
      paddingBottom: scaleSize(40),
    },
    inactiveDot: {
      width: scaleSize(11),
      height: scaleSize(11),
      borderRadius: scaleSize(11),
      backgroundColor: '#212121',
      marginHorizontal: scaleSize(4),
    },
    footer: {
      flexDirection: 'row',
      paddingHorizontal: PADDING,
      paddingBottom: scaleSize(34),
      gap: scaleSize(10),
    },
    skipBtn: {
      width: scaleSize(83),
      height: scaleSize(50),
      justifyContent: 'center',
      alignItems: 'center',
    },
    skipText: {
      color: colors.text.muted,
      fontSize: scaleFontSize(16),
      fontFamily: 'Roboto',
    },
    nextBtn: {
      flex: 1,
      height: scaleSize(50),
      backgroundColor: colors.brand.primary,
      justifyContent: 'center',
      alignItems: 'center',
      borderRadius: scaleSize(6),
    },
    getStartedBtn: {
      flex: 1,
      height: scaleSize(50),
      backgroundColor: colors.brand.primary,
      justifyContent: 'center',
      alignItems: 'center',
      borderRadius: scaleSize(6),
    },
    primaryBtnText: {
      color: colors.text.primary,
      fontSize: scaleFontSize(18),
      fontWeight: '600',
      fontFamily: 'Roboto',
    },
  });

export default OnboardingScreen;
