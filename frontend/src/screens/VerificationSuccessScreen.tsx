import React from "react";
import { View, Text } from "react-native";
import { useNavigation, useRoute } from "@react-navigation/native";
import StyledSolidButton from "../components/StyledSolidButton";
import SecondaryLogo from "@assets/loginVerification/Secondary-logo.svg";
import VerifiedLogo from "@assets/loginVerification/Verified-shield-icon.svg";
import { typography } from "theme/typography";
import { checkUserExists } from "api/auth";

const VerificationSuccessScreen: React.FC = () => {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const phoneNumber = route.params?.phoneNumber;

  const handleExplorePress = async () => {
    const exists = await checkUserExists(phoneNumber);
    if (exists?.data?.exists) {
      navigation.navigate("Home");
    } else {
      navigation.navigate("SelectLanguageScreen");
    }
  };

  return (
    <View
      style={{
        flex: 1,
        backgroundColor: "#121212",
        paddingHorizontal: 20,
        paddingTop: 60,
        justifyContent: "space-between",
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
            backgroundColor: "#929596",
            marginBottom: 30,
            alignSelf: "stretch",
          }}
        />

        {/* Illustration */}
        <View style={{ marginBottom: 30 }}>
          <VerifiedLogo width={90} height={109} />
        </View>

        {/* Title */}
        <Text style={[typography.heading1, { marginBottom: 16 }]}>
          Verified!!
        </Text>
        <Text
          style={[
            typography.heading2,
            { marginBottom: 10, textAlign: "center" },
          ]}
        >
          Your account has been verified successfully
        </Text>
      </View>

      <View style={{ marginBottom: 20 }}>
        <StyledSolidButton
          title="Start Exploring"
          onPress={handleExplorePress}
        />
      </View>
    </View>
  );
};

export default VerificationSuccessScreen;
