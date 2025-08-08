import React, { useState, useRef, useEffect } from "react";
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  KeyboardAvoidingView,
  Platform,
  ActivityIndicator,
} from "react-native";
import { useNavigation, useRoute } from "@react-navigation/native";
import SecondaryLogo from "@assets/loginVerification/Secondary-logo.svg";
import MobileIcon from "@assets/loginVerification/Mobile-Illustration-OTP.svg";
import { typography } from "theme/typography";
import { verifyOtp, sendOtp } from "api/auth";
import * as SecureStore from "expo-secure-store";
import { otpSchema } from "../schemas/validationSchemas";
import { getErrorMessage } from "utils/error.";

const OTP_LENGTH = 6;

const OtpVerificationScreen: React.FC = () => {
  const navigation = useNavigation<any>();
  const [otp, setOtp] = useState<string[]>(Array(OTP_LENGTH).fill(""));
  const [errors, setErrors] = useState<{ otp?: string }>({});
  const inputRefs = useRef<TextInput[]>([]);
  const [timer, setTimer] = useState(59);
  const [loading, setLoading] = useState(false);
  const [resending, setResending] = useState(false);
  const route = useRoute<any>();

  const { verificationId, phoneNumber, countryCode } = route.params;
  const [currentVerificationId, setCurrentVerificationId] =
    useState(verificationId);

  // Countdown timer
  useEffect(() => {
    if (timer > 0) {
      const interval = setInterval(() => setTimer((t) => t - 1), 1000);
      return () => clearInterval(interval);
    }
  }, [timer]);

  const handleChange = (text: string, index: number) => {
    if(otp.every(otp => otp.trim() !== "")){
      return
    }
    setErrors({});
    if (text.length > 1) {
      return setOtpFromString(text);
    }
    const newOtp = [...otp];
    newOtp[index] = text.replace(/[^0-9]/g, "");
    setOtp(newOtp);
    if (text && index < OTP_LENGTH - 1) {
      inputRefs.current[index + 1]?.focus();
    }
  };

  useEffect(()=>{
    if(otp.every(otp => otp.trim() !== "")){
      handleVerify()
    }
  },[otp])

  const setOtpFromString = (value: string) => {
    const onlyDigits = value.replace(/\D/g, "");
    if (!onlyDigits) return;
    const next = Array(OTP_LENGTH)
      .fill("")
      .map((_, i) => onlyDigits[i] ?? "");
    setOtp(next);
    const firstEmptyIndex = next.findIndex((d) => !d);
    const focusIndex =
      firstEmptyIndex === -1 ? OTP_LENGTH - 1 : firstEmptyIndex;
    inputRefs.current[focusIndex]?.focus();
  };

  const handleKeyPress = (key: string, index: number) => {
    setErrors({});
    if (key === "Backspace") {
      if (otp[index]) {
        const newOtp = [...otp];
        newOtp[index] = "";
        setOtp(newOtp);
      } else if (index > 0) {
        inputRefs.current[index - 1]?.focus();
        const newOtp = [...otp];
        newOtp[index - 1] = "";
        setOtp(newOtp);
      }
    }
  };

  const handleVerify = async () => {
    setErrors({});
    try {
      await otpSchema.validate({ otp }, { abortEarly: false });
    } catch (err: any) {
      const fieldErrors: Record<string, string> = {};
      err.inner?.forEach((e: any) => {
        if (e.path && !fieldErrors[e.path]) {
          fieldErrors[e.path] = e.message;
        }
      });
      setErrors(fieldErrors);
      return;
    }
    setLoading(true);
    try {
      const code = otp.join("");
      const fullPhoneNumber = `${countryCode.replace("+", "")}${phoneNumber}`;
      const res = await verifyOtp(currentVerificationId, fullPhoneNumber, code);
      if (res?.data?.verified && res?.data?.access) {
        await SecureStore.setItemAsync("accessToken", res?.data?.access);
        await SecureStore.setItemAsync("refreshToken", res?.data?.refresh);
        await SecureStore.setItemAsync("userId", res?.data?.user);
        navigation.replace("VerificationSuccessScreen");
      } else {
        setErrors({ otp: res?.data?.message || "Invalid OTP" });
      }
    } catch (err) {
      setErrors({ otp: getErrorMessage(err) || "OTP verification failed" });
    } finally {
      setLoading(false);
    }
  };

  const handleResendOtp = async () => {
    if (timer > 0) return;
    setResending(true);
    setErrors({});
    try {
      const countryCodeNumber = countryCode?.replace("+", "") || "91";
      const res = await sendOtp(countryCodeNumber, phoneNumber);

      if (res?.data) {
        const newVerificationId = res?.data?.data?.verificationId;
        if (newVerificationId) {
          setCurrentVerificationId(String(newVerificationId));
        }
        setOtp(Array(OTP_LENGTH).fill(""));
        inputRefs.current[0]?.focus();
        setTimer(59);
      } else {
        setErrors({ otp: res?.data?.message || "Failed to resend OTP" });
      }
    } catch (err) {
      setErrors({ otp: getErrorMessage(err) || "Failed to resend OTP" });
    } finally {
      setResending(false);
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
        <View>
          {/* Logo */}
          <View style={{ marginBottom: 30, alignItems: "center" }}>
            <SecondaryLogo width={480} height={80} />
          </View>

          <View
            style={{
              height: 1,
              backgroundColor: "rgba(255, 255, 255, 0.2)",
              marginBottom: 30,
            }}
          />

          {/* Icon */}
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

          {/* Label */}
          <Text
            style={[typography.heading2, { fontSize: 20, marginBottom: 10 }]}
          >
            Verification Code *
          </Text>

          {/* OTP Inputs */}
          <View style={{ flexDirection: "row", marginBottom: 5 }}>
            {otp.map((digit, index) => (
              <TextInput
                key={index}
                style={{
                  flex: 1,
                  height: 50,
                  borderWidth: 1,
                  borderColor: errors.otp ? "red" : "#555",
                  borderRadius: 8,
                  textAlign: "center",
                  color: "#1E1E1E",
                  fontSize: 17,
                  marginHorizontal: 3,
                  backgroundColor: "#fff",
                }}
                keyboardType="numeric"
                maxLength={6}
                value={digit}
                onChangeText={(text) => handleChange(text, index)}
                onKeyPress={({ nativeEvent }) =>
                  handleKeyPress(nativeEvent.key, index)
                }
                contextMenuHidden={false}
                selectTextOnFocus
                textContentType="oneTimeCode"
                autoComplete="one-time-code"
                ref={(ref) => {
                  if (ref) inputRefs.current[index] = ref;
                }}
              />
            ))}
          </View>

          {/* Error Message */}
          {errors.otp && (
            <Text style={{ color: "red", fontSize: 12, marginBottom: 8 }}>
              {errors.otp}
            </Text>
          )}

          {/* Info Row */}
          <View
            style={{
              flexDirection: "row",
              justifyContent: "space-between",
              marginBottom: 8,
            }}
          >
            <Text style={[typography.smallText, { fontSize: 14 }]}>
              Enter 6 digit code sent to your mobile number
            </Text>
            <Text style={[typography.smallText, { fontSize: 16 }]}>
              0:{timer.toString().padStart(2, "0")}
            </Text>
          </View>

          {/* Resend Link */}
          <Text style={[typography.smallText, { fontSize: 14 }]}>
            Didn’t receive OTP?{" "}
            <Text
              style={{
                color: timer === 0 ? "#E53935" : "#999",
                fontWeight: "bold",
                fontSize: 14,
              }}
              onPress={handleResendOtp}
            >
              {resending ? "Sending..." : "Resend OTP"}
            </Text>
          </Text>
        </View>

        {/* Verify Button */}
        <View style={{ marginBottom: 20 }}>
          <TouchableOpacity
            style={{
              backgroundColor: otp.some((d) => !d) ? "#999" : "#E53935",
              paddingVertical: 14,
              borderRadius: 6,
              alignItems: "center",
            }}
            onPress={handleVerify}
            disabled={loading || otp.some((d) => !d)}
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
