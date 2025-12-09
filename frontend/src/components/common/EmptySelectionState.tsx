import React from "react";
import { View, StyleSheet } from "react-native";
import GlobalText from "./GlobalText";
import { scaleSize, scaleFontSize } from "../../utils/responsiveUtils";

type EmptySelectionStateProps = {
  message: string;
};

/**
 * Empty state component displayed when user enters selection mode
 * but there are no items available to select.
 */
const EmptySelectionState: React.FC<EmptySelectionStateProps> = ({
  message,
}) => {
  return (
    <View style={styles.container}>
      <GlobalText style={styles.message}>{message}</GlobalText>
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#0F0F0F",
    alignItems: "center",
    justifyContent: "center",
    paddingHorizontal: scaleSize(40),
  },
  message: {
    color: "#929596",
    fontSize: scaleFontSize(16),
    textAlign: "center",
  },
});

export default EmptySelectionState;
