import React, { useEffect } from 'react';
import { View, Image, StyleSheet } from 'react-native';
import { useTheme } from '@/contexts/ThemeContext';
import KsSplashLogo from '../assets/ks_splash_screen_logo.svg';

type Props = {
  onAnimationFinish: () => void;
};

const SplashScreen = ({ onAnimationFinish }: Props) => {
  const { colors } = useTheme();

  useEffect(() => {
    const timer = setTimeout(() => {
      onAnimationFinish();
    }, 2000); // Show for 2 seconds

    return () => clearTimeout(timer);
  }, [onAnimationFinish]);

  return (
    <View style={styles.container}>
      <View style={[StyleSheet.absoluteFill, { backgroundColor: colors.background.primary }]} />
      <KsSplashLogo width={240} height={240} color={colors.text.primary} />
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
  },
  logo: {
    width: '60%',
    height: '60%',
  },
});

export default SplashScreen;
