import React, { useState, useRef } from "react";
import {
  View,
  StyleSheet,
  Pressable,
  Animated,
  LayoutAnimation,
  Platform,
  UIManager,
} from "react-native";
import { LinearGradient } from "expo-linear-gradient";
import GlobalText from "../common/GlobalText";
import { scaleSize } from "../../utils/responsiveUtils";

if (
  Platform.OS === "android" &&
  UIManager.setLayoutAnimationEnabledExperimental
) {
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
    outputRange: ["0deg", "180deg"],
  });

  const gradientColors: [string, string] = ["#0F0F0F", "#3D1A1A"];

  if (isExpanded) {
    return (
      <View style={styles.expandedWrapper}>
        <Pressable onPress={handleToggle}>
          <LinearGradient
            colors={gradientColors}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 0.2 }}
            style={styles.container}
          >
            <View style={styles.header}>
              <GlobalText style={styles.question}>{question}</GlobalText>
              <Animated.View
                style={[
                  styles.iconContainer,
                  { transform: [{ rotate: rotateInterpolate }] },
                ]}
              >
                <ChevronDownIcon />
              </Animated.View>
            </View>
          </LinearGradient>
        </Pressable>

        <LinearGradient
          colors={gradientColors}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 0.2 }}
          style={styles.answerBox}
        >
          <GlobalText style={styles.answer}>{answer}</GlobalText>
        </LinearGradient>
      </View>
    );
  }

  return (
    <Pressable style={styles.container} onPress={handleToggle}>
      <View style={styles.header}>
        <GlobalText style={styles.question} numberOfLines={2}>
          {question}
        </GlobalText>
        <Animated.View
          style={[
            styles.iconContainer,
            { transform: [{ rotate: rotateInterpolate }] },
          ]}
        >
          <ChevronDownIcon />
        </Animated.View>
      </View>
    </Pressable>
  );
};

const ChevronDownIcon = () => (
  <View style={styles.chevron}>
    <View style={styles.chevronLeft} />
    <View style={styles.chevronRight} />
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
    borderColor: "#3A3A3A",
    paddingHorizontal: scaleSize(16),
    paddingVertical: scaleSize(14),
    marginBottom: scaleSize(12),
    overflow: "hidden",
  },
  header: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  question: {
    flex: 1,
    color: "#929596",
    fontSize: scaleSize(14),
    fontFamily: "Roboto_400Regular",
    lineHeight: scaleSize(20),
    marginRight: scaleSize(12),
  },
  iconContainer: {
    width: scaleSize(24),
    height: scaleSize(24),
    justifyContent: "center",
    alignItems: "center",
  },
  answerBox: {
    borderRadius: scaleSize(8),
    borderWidth: 2,
    borderColor: "#3A3A3A",
    paddingHorizontal: scaleSize(16),
    paddingVertical: scaleSize(14),
    overflow: "hidden",
  },
  answer: {
    color: "#929596",
    fontSize: scaleSize(14),
    fontFamily: "Roboto_400Regular",
    lineHeight: scaleSize(21),
  },
  chevron: {
    width: scaleSize(12),
    height: scaleSize(8),
    position: "relative",
  },
  chevronLeft: {
    position: "absolute",
    width: scaleSize(8),
    height: scaleSize(2),
    backgroundColor: "#929596",
    borderRadius: 1,
    transform: [{ rotate: "45deg" }],
    left: 0,
    top: scaleSize(3),
  },
  chevronRight: {
    position: "absolute",
    width: scaleSize(8),
    height: scaleSize(2),
    backgroundColor: "#929596",
    borderRadius: 1,
    transform: [{ rotate: "-45deg" }],
    right: 0,
    top: scaleSize(3),
  },
});

export default ExpandableCard;
