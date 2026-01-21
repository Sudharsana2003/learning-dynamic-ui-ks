import React, { useRef, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  Dimensions,
  TouchableOpacity,
  NativeScrollEvent,
  NativeSyntheticEvent,
  SafeAreaView,
} from 'react-native';
import { useTranslation } from 'react-i18next';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { setOnboardingCompleted } from '../utils/onboardingStorage';
import { useTheme } from '../contexts/ThemeContext';

import Obs1 from '../assets/onboarding/obs1.svg';
import Obs2 from '../assets/onboarding/obs2.svg';
import Obs3 from '../assets/onboarding/obs3.svg';

const { width: SCREEN_WIDTH } = Dimensions.get('window');
const PADDING = 40;
const SLIDE_WIDTH = SCREEN_WIDTH;

type SlideKey = 'slide_1' | 'slide_2' | 'slide_3';

type Slide = {
  key: SlideKey;
  Image: React.FC<any>;
};

const SLIDES: Slide[] = [
  { key: 'slide_1', Image: Obs1 },
  { key: 'slide_2', Image: Obs2 },
  { key: 'slide_3', Image: Obs3 },
];

const OnboardingScreen = () => {
  const { colors } = useTheme();
  const { t } = useTranslation();
  const navigation = useNavigation<NativeStackNavigationProp<any>>();
  const flatListRef = useRef<FlatList<Slide>>(null);
  const [index, setIndex] = useState(0);

  const onScrollEnd = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const newIndex = Math.round(e.nativeEvent.contentOffset.x / SLIDE_WIDTH);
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
    navigation.replace('PhoneNumber');
  };

  const styles = createStyles(colors);

  return (
    <SafeAreaView style={styles.container}>
      <FlatList
        ref={flatListRef}
        data={SLIDES}
        keyExtractor={(item) => item.key}
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        onMomentumScrollEnd={onScrollEnd}
        renderItem={({ item }) => {
          const SlideImage = item.Image;
          return (
            <View style={styles.slide}>
              <View style={styles.imageWrapper}>
                {/* Image sized to 400 or screen width - padding */}
                <SlideImage width={Math.min(400, SCREEN_WIDTH - 48)} height={400} />
              </View>

              <Text style={styles.title}>{t(`onboarding.${item.key}.title`)}</Text>

              {/* Gap between title and subtitle = 34 */}
              <View style={styles.titleSubtitleGap} />

              <Text style={styles.subtitle}>{t(`onboarding.${item.key}.subtitle`)}</Text>
            </View>
          );
        }}
      />

      {/* Pagination dots */}
      <View style={styles.dotsContainer}>
        {SLIDES.map((_, i) => (
          <View key={i} style={i === index ? styles.activeDot : styles.inactiveDot} />
        ))}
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

const createStyles = (colors: any) =>
  StyleSheet.create({
    container: {
      flex: 1,
      backgroundColor: colors.background.primary,
    },
    title: {
      fontSize: 34,
      fontWeight: '700',
      fontFamily: 'Roboto',
      color: colors.text.primary,
      textAlign: 'center',
      lineHeight: 34,
    },
    subtitle: {
      fontSize: 20,
      fontWeight: '400',
      fontFamily: 'Roboto',
      color: colors.text.muted,
      textAlign: 'center',
      lineHeight: 20,
    },
    activeDot: {
      width: 46,
      height: 11,
      borderRadius: 12,
      backgroundColor: '#CF2E4E',
    },
    inactiveDot: {
      width: 11,
      height: 11,
      borderRadius: 11,
      backgroundColor: colors.background.secondary,
    },
    skipText: {
      color: colors.text.muted,
      fontSize: 16,
      fontFamily: 'Roboto',
    },
    nextBtn: {
      flex: 1,
      height: 50,
      backgroundColor: '#CF2E4E',
      justifyContent: 'center',
      alignItems: 'center',
      borderRadius: 6,
      width: 307,
    },
    getStartedBtn: {
      flex: 1,
      height: 50,
      backgroundColor: '#CF2E4E',
      justifyContent: 'center',
      alignItems: 'center',
      borderRadius: 6,
    },
    primaryBtnText: {
      color: colors.text.primary,
      fontSize: 18,
      fontWeight: '600',
      fontFamily: 'Roboto',
    },
    slide: {
      width: SLIDE_WIDTH,
      alignItems: 'center',
      paddingHorizontal: PADDING,
    },
    imageWrapper: {
      marginTop: 40,
      marginBottom: 40,
      justifyContent: 'center',
      alignItems: 'center',
    },
    titleSubtitleGap: {
      height: 34,
    },
    dotsContainer: {
      flexDirection: 'row',
      justifyContent: 'center',
      alignItems: 'center',
      gap: 8,
      marginBottom: 60,
    },
    footer: {
      flexDirection: 'row',
      paddingHorizontal: PADDING,
      paddingBottom: 24,
      gap: 10,
    },
    skipBtn: {
      width: 83,
      height: 50,
      justifyContent: 'center',
      alignItems: 'center',
    },
  });

export default OnboardingScreen;
