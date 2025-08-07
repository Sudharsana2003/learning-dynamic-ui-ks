import React from "react";
import { View, StyleSheet } from "react-native";
import LottieView from "lottie-react-native";

type Props = {
  onAnimationFinish: () => void;
};

const SplashScreen = ({ onAnimationFinish }: Props) => {
  return (
    <View style={{ flex: 1 }}>
      <View style={[StyleSheet.absoluteFill, { backgroundColor: "#000" }]} />
      <LottieView
        source={require("../assets/animations/splash.json")}
        autoPlay
        onAnimationFinish={onAnimationFinish}
        style={StyleSheet.absoluteFill}
        resizeMode="cover"
        renderMode="HARDWARE"
      />
    </View>
  );
};

export default SplashScreen;
