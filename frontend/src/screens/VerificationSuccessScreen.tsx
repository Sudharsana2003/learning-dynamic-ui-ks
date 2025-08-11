import React from "react";
import { View, Text, TouchableOpacity } from "react-native";
import { useNavigation } from "@react-navigation/native";
import StyledSolidButton from "../components/StyledSolidButton";
import SecondaryLogo from "@assets/loginVerification/Secondary-logo.svg";
import VerifiedLogo from "@assets/loginVerification/Verified-shield-icon.svg";
import { typography } from "theme/typography";

const VerificationSuccessScreen: React.FC = () => {
  const navigation = useNavigation<any>();

  return (
    <View
      style={{
        flex: 1,
        backgroundColor: "#121212",
        paddingHorizontal: 20,
        paddingTop: 60,
        justifyContent: "space-between", // Push content & button apart
      }}
    >
      {/* Main content */}
      <View style={{ alignItems: "center" }}>
        {/* Logo */}
        <View style={{ marginBottom: 30, alignItems: "center" }}>
          <SecondaryLogo width={480} height={80} />
        </View>

        {/* Horizontal line */}
        <View
          style={{
            height: 1,
            backgroundColor: "rgba(255,255,255,0.2)", // stronger than 0.2
            marginBottom: 30,
            alignSelf: "stretch",
          }}
        />

        {/* Illustration */}
        <View style={{ marginBottom: 30 }}>
          <VerifiedLogo width={90} height={109} />
        </View>

        {/* Title */}
        <Text
          style={[
            typography.bodyText,
            {
              fontSize: 24,
              fontWeight: "bold",
              marginBottom: 10,
              textAlign: "center",
            },
          ]}
        >
          Verified!!
        </Text>
        <Text
          style={[
            typography.heading2,
            { fontSize: 16, marginBottom: 10, textAlign: "center" },
          ]}
        >
          Your account has been verified successfully
        </Text>
      </View>

      {/* Fixed bottom button */}
      <View style={{ marginBottom: 20 }}>
        <StyledSolidButton
          title="Start Exploring"
          onPress={() => navigation.navigate("Home")}
        />
      </View>
    </View>
  );
};

export default VerificationSuccessScreen;
