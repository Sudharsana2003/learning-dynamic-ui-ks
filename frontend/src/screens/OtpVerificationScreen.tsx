import React, { useState, useRef, useEffect } from "react";
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  KeyboardAvoidingView,
  Platform,
  ActivityIndicator,
  Alert,
} from "react-native";
import { useNavigation, useRoute } from "@react-navigation/native";
import SecondaryLogo from "@assets/loginVerification/Secondary-logo.svg";
import MobileIcon from "@assets/loginVerification/Mobile-Illustration-OTP.svg";
import { typography } from "theme/typography";
import { verifyOtp } from "api/auth";
import * as SecureStore from "expo-secure-store";

const OTP_LENGTH = 6;

const OtpVerificationScreen: React.FC = () => {
  const navigation = useNavigation<any>();
  const [otp, setOtp] = useState<string[]>(Array(OTP_LENGTH).fill(""));
  const inputRefs = useRef<TextInput[]>([]);
  const [timer, setTimer] = useState(59);
  const [loading, setLoading] = useState(false);

  const route = useRoute<any>();

  const { verificationId, phoneNumber } = route.params;

  // Countdown timer
  useEffect(() => {
    if (timer > 0) {
      const interval = setInterval(() => setTimer((t) => t - 1), 1000);
      return () => clearInterval(interval);
    }
  }, [timer]);

  // Handle OTP digit input
  const handleChange = (text: string, index: number) => {
    if (/^\d$/.test(text)) {
      const newOtp = [...otp];
      newOtp[index] = text;
      setOtp(newOtp);

      if (index < OTP_LENGTH - 1) {
        inputRefs.current[index + 1].focus();
      }
    }
  };

  // Fix backspace behavior
  const handleKeyPress = (key: string, index: number) => {
    if (key === "Backspace") {
      if (otp[index]) {
        // Just clear the current box
        const newOtp = [...otp];
        newOtp[index] = "";
        setOtp(newOtp);
      } else if (index > 0) {
        // Move to the previous box and clear it
        inputRefs.current[index - 1].focus();
        const newOtp = [...otp];
        newOtp[index - 1] = "";
        setOtp(newOtp);
      }
    }
  };

  const handleVerify = async () => {
    const code = otp.join("");
    if (code.length !== 6) {
      Alert.alert("Error", "Please enter the full 6-digit OTP");
      return;
    }

    try {
      const res = await verifyOtp(verificationId, phoneNumber, code);
      if (res?.data?.verified && res?.data?.access) {
        await SecureStore.setItemAsync("accessToken", res?.data?.access);
        await SecureStore.setItemAsync("refreshToken", res?.data?.refresh);
        navigation.replace("VerificationSuccessScreen");
      } else {
        Alert.alert("Error", res.data.message || "Invalid OTP");
      }
    } catch (err) {
      console.error(err);
      Alert.alert("Error", "OTP verification failed");
    }
  };

  return (
    <KeyboardAvoidingView
      style={{
        flex: 1,
        backgroundColor: "#121212",
        paddingHorizontal: 20,
        paddingTop: 60,
      }}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
    >
      <View style={{ flex: 1, justifyContent: "space-between" }}>
        {/* Top Content */}
        <View>
          {/* Logo */}
          <View style={{ marginBottom: 30, alignItems: "center" }}>
            <SecondaryLogo width={480} height={80} />
          </View>

          {/* Horizontal line */}
          <View
            style={{
              height: 1,
              backgroundColor: "rgba(255, 255, 255, 0.2)", // subtle white/gray line
              marginBottom: 30,
            }}
          />

          {/* Illustration */}
          <View style={{ marginBottom: 20, alignItems: "center" }}>
            <MobileIcon width={115} height={115} />
          </View>

          {/* Title */}
          <Text
            style={[
              typography.bodyText,
              { fontSize: 24, fontWeight: "bold", marginBottom: 10 },
            ]}
          >
            OTP Verification
          </Text>
          <Text style={[typography.smallText, { marginBottom: 10 }]}>
            OTP has been sent to your mobile number
          </Text>

          <Text
            style={[typography.heading2, { fontSize: 20, marginBottom: 10 }]}
          >
            Verification Code *
          </Text>

          {/* OTP Inputs */}
          <View style={{ flexDirection: "row", marginBottom: 10 }}>
            {otp.map((digit, index) => (
              <TextInput
                key={index}
                style={{
                  flex: 1,
                  height: 50,
                  borderWidth: 1,
                  borderColor: "#555",
                  borderRadius: 8,
                  textAlign: "center",
                  color: "#1E1E1E",
                  fontSize: 17,
                  marginHorizontal: 3,
                  backgroundColor: "#fff",
                }}
                keyboardType="numeric"
                maxLength={1}
                value={digit}
                onChangeText={(text) => handleChange(text, index)}
                onKeyPress={({ nativeEvent }) =>
                  handleKeyPress(nativeEvent.key, index)
                }
                ref={(ref) => {
                  if (ref) inputRefs.current[index] = ref;
                }}
              />
            ))}
          </View>

          <View
            style={{
              flexDirection: "row",
              justifyContent: "space-between",
              marginBottom: 8,
            }}
          >
            <Text
              style={[typography.smallText, { marginBottom: 5, fontSize: 14 }]}
            >
              Enter 6 digit code sent to your mobile number
            </Text>
            <Text style={[typography.smallText, { fontSize: 16 }]}>
              0:{timer.toString().padStart(2, "0")}
            </Text>
          </View>

          {/* Resend */}
          <Text style={[typography.smallText, { fontSize: 14 }]}>
            Didn’t receive OTP?{" "}
            <Text
              style={[
                typography.smallText,
                { color: "#E53935", fontWeight: "bold", fontSize: 14 },
              ]}
              onPress={() => setTimer(59)}
            >
              Resend OTP
            </Text>
          </Text>
        </View>

        {/* Bottom Button */}
        <View style={{ marginBottom: 20 }}>
          <TouchableOpacity
            style={{
              backgroundColor: "#E53935",
              paddingVertical: 14,
              borderRadius: 6,
              alignItems: "center",
            }}
            onPress={handleVerify}
            disabled={loading}
          >
            {loading ? (
              <ActivityIndicator color="#fff" />
            ) : (
              <Text style={{ color: "#fff", fontSize: 16, fontWeight: "bold" }}>
                Verify OTP
              </Text>
            )}
          </TouchableOpacity>
        </View>
      </View>
    </KeyboardAvoidingView>
  );
};

export default OtpVerificationScreen;
