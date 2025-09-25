import { IconProps } from "@/types/iconTypes";
import React from "react";
import { Svg, Path } from "react-native-svg";

const BackIcon: React.FC<IconProps> = ({ size, color = "black" }) => {
  return (
    <Svg
      fill="none"
      viewBox="0 0 24 24"
      strokeWidth="2.5"
      stroke={color}
      width={size}
      height={size}
    >
      <Path
        strokeLinecap="round"
        strokeLinejoin="round"
        d="M15.75 19.5 8.25 12l7.5-7.5"
      />
    </Svg>
  );
};

export default BackIcon;
