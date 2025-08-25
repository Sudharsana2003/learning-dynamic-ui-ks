import React from "react";
import {
  TouchableOpacity,
  Text,
  ActivityIndicator,
  StyleSheet,
  TouchableOpacityProps,
  StyleProp,
  ViewStyle,
} from "react-native";

interface StyledSolidButtonProps extends TouchableOpacityProps {
  title: string;
  loading?: boolean;
  style?: StyleProp<ViewStyle>;
}

const StyledSolidButton: React.FC<StyledSolidButtonProps> = ({
  title,
  loading,
  disabled,
  style,             // <-- grab style
  ...props
}) => {
  return (
    <TouchableOpacity
      style={[
        styles.button,
        (disabled || loading) && styles.disabledButton,
        style,             // <-- merge caller styles last
      ]}
      disabled={disabled || loading}
      {...props}
    >
      {loading ? (
        <ActivityIndicator color="#fff" />
      ) : (
        <Text style={styles.buttonText}>{title}</Text>
      )}
    </TouchableOpacity>
  );
};

const styles = StyleSheet.create({
  button: {
    backgroundColor: "#CF2E4E",
    paddingVertical: 14,
    borderRadius: 6,
    alignItems: "center",
  },
  disabledButton: {
    backgroundColor: "#999",
  },
  buttonText: {
    color: "#fff",
    fontSize: 16,
    fontWeight: "bold",
  },
});

export default StyledSolidButton;
