import React from "react";
import { Pressable, Text } from "react-native";
import { BackButtonProps } from "@/types/components";
import BackIcon from "@/components/common/BackIcon";
import { typography } from "theme/typography";

const BackButton = ({ onPress, label, labelStyle, color }: BackButtonProps) => {
  return (
    <Pressable
      hitSlop={10}
      onPress={onPress}
      style={[
        {
          flexDirection: "row",
          alignItems: "center",
          columnGap: 8,
        },
      ]}
    >
      <BackIcon color={color || "#ffffff"} size={24} />
      {label && (
        <Text
          style={{
            ...labelStyle,
            ...typography.bodyText,
            includeFontPadding: false,
            color: color || "#ffffff",
          }}
        >
          {label}
        </Text>
      )}
    </Pressable>
  );
};

export default BackButton;
