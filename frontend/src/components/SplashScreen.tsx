import React, { useEffect } from 'react';
import { View, Image, StyleSheet } from 'react-native';
import { useTheme } from '@/contexts/ThemeContext';
import { KS_LOGO } from '@/constants/logos';

type Props = {
  onAnimationFinish: () => void;
};

const SplashScreen = ({ onAnimationFinish }: Props) => {
  const { colors, isDark } = useTheme();

  useEffect(() => {
    const timer = setTimeout(() => {
      onAnimationFinish();
    }, 2000); // Show for 2 seconds

    return () => clearTimeout(timer);
  }, [onAnimationFinish]);

  return (
    <View style={styles.container}>
      <View style={[StyleSheet.absoluteFill, { backgroundColor: colors.background.primary }]} />
      <Image source={KS_LOGO} style={styles.logo} resizeMode="contain" />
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
