import React, { useState, useRef, useEffect, useContext } from "react";
import {
  View,
  Text,
  TextInput,
  KeyboardAvoidingView,
  Platform,
  Animated,
  Vibration,
} from "react-native";
import { safeHaptics } from "../utils/nativeModuleGuards";
import StyledSolidButton from "../components/StyledSolidButton";
import { useNavigation, useRoute } from "@react-navigation/native";
import SecondaryLogo from "@assets/loginVerification/Secondary-logo.svg";
import MobileIcon from "@assets/loginVerification/Mobile-Illustration-OTP.svg";
import { typography } from "theme/typography";
import { verifyOtp, sendOtp } from "api/auth";
import * as SecureStore from "expo-secure-store";
import { otpSchema } from "../schemas/validationSchemas";
import { getErrorMessage } from "utils/error.";
import { AuthContext } from "../../App";

const OTP_LENGTH = 6;

const OtpVerificationScreen: React.FC = () => {
  const navigation = useNavigation<any>();
  const { signIn } = useContext(AuthContext);

  // Component state management for OTP verification flow
  const [otp, setOtp] = useState<string[]>(Array(OTP_LENGTH).fill(""));
  const [errors, setErrors] = useState<{ otp?: string }>({});
  const [focusedIndex, setFocusedIndex] = useState<number | null>(null);
  const [filledIndices, setFilledIndices] = useState<Set<number>>(new Set());
  const [isSuccess, setIsSuccess] = useState(false);
  const inputRefs = useRef<TextInput[]>([]);
  const [timer, setTimer] = useState(59);
  const [loading, setLoading] = useState(false);
  const [resending, setResending] = useState(false);
  
  // Animation values
  const shakeAnimation = useRef(new Animated.Value(0)).current;
  const scaleAnimations = useRef(
    Array(OTP_LENGTH).fill(0).map(() => new Animated.Value(1))
  ).current;
  const successAnimation = useRef(new Animated.Value(0)).current;
  const route = useRoute<any>();

  const { verificationId, phoneNumber, countryCode } = route.params;
  const [currentVerificationId, setCurrentVerificationId] =
    useState(verificationId);

  // Safe haptic feedback functions that work in both dev and production
  const safeHapticImpact = (style: 'light' | 'medium' | 'heavy') => {
    safeHaptics.impactAsync(style);
  };

  const safeHapticNotification = (type: 'success' | 'warning' | 'error') => {
    safeHaptics.notificationAsync(type);
  };

  // Animation functions
  const animateScale = (index: number, scale: number = 1.1) => {
    Animated.sequence([
      Animated.timing(scaleAnimations[index], {
        toValue: scale,
        duration: 100,
        useNativeDriver: true,
      }),
      Animated.timing(scaleAnimations[index], {
        toValue: 1,
        duration: 100,
        useNativeDriver: true,
      }),
    ]).start();
  };

  const animateShake = () => {
    Animated.sequence([
      Animated.timing(shakeAnimation, {
        toValue: 10,
        duration: 50,
        useNativeDriver: true,
      }),
      Animated.timing(shakeAnimation, {
        toValue: -10,
        duration: 50,
        useNativeDriver: true,
      }),
      Animated.timing(shakeAnimation, {
        toValue: 10,
        duration: 50,
        useNativeDriver: true,
      }),
      Animated.timing(shakeAnimation, {
        toValue: 0,
        duration: 50,
        useNativeDriver: true,
      }),
    ]).start();
  };

  const animateSuccess = () => {
    setIsSuccess(true);
    Animated.timing(successAnimation, {
      toValue: 1,
      duration: 500,
      useNativeDriver: true,
    }).start();
  };

  // Dynamic styling function for OTP input fields based on state
  const getInputStyle = (index: number) => {
    const isFocused = focusedIndex === index;
    const isFilled = filledIndices.has(index);
    const hasError = !!errors.otp;
    const isEmpty = !otp[index];

    return {
      height: 56, // Larger touch target
      borderWidth: 2, // Thicker border for better visibility
      borderRadius: 12, // More rounded corners
      textAlign: 'center' as const,
      fontSize: 20, // Larger font
      fontWeight: 'bold' as const,
      
      // Dynamic colors based on state
      borderColor: hasError 
        ? '#FF3B30' // Error red
        : isFocused 
          ? '#007AFF' // Focus blue
          : isFilled 
            ? '#34C759' // Success green
            : isEmpty 
              ? '#C7C7CC' // Empty gray
              : '#8E8E93', // Filled gray
      
      backgroundColor: hasError
        ? '#FFF5F5' // Light red background
        : isFocused
          ? '#F0F8FF' // Light blue background
          : isFilled
            ? '#F0FFF4' // Light green background
            : '#FFFFFF', // White background
      
      color: hasError
        ? '#FF3B30'
        : isFilled
          ? '#1D1D1F'
          : '#8E8E93',
      
      // Shadow for depth
      shadowColor: isFocused ? '#007AFF' : '#000',
      shadowOffset: { width: 0, height: isFocused ? 4 : 2 },
      shadowOpacity: isFocused ? 0.3 : 0.1,
      shadowRadius: isFocused ? 8 : 4,
      elevation: isFocused ? 8 : 2,
    } as const;
  };

  // Timer countdown for resend OTP functionality
  useEffect(() => {
    if (timer > 0) {
      const interval = setInterval(() => setTimer((t) => t - 1), 1000);
      return () => clearInterval(interval);
    }
  }, [timer]);

  // Handles OTP input with validation, haptic feedback, and auto-navigation
  const handleChange = (text: string, index: number) => {
    // Prevent input if OTP is already complete
    if (otp.every((otp) => otp.trim() !== "")) {
      return;
    }

    // Clear any existing errors
    setErrors({});

    // Handle multi-character paste scenarios
    if (text.length > 1) {
      safeHapticImpact('medium');
      return setOtpFromString(text);
    }

    // Validate input - only allow numeric characters
    const cleanText = text.replace(/[^0-9]/g, "");
    if (text !== cleanText && text.length > 0) {
      safeHapticNotification('error');
      animateShake();
      return;
    }

    // Provide haptic feedback for valid input
    if (cleanText) {
      safeHapticImpact('light');
      animateScale(index);
    }

    // Update OTP state
    const newOtp = [...otp];
    newOtp[index] = cleanText;
    setOtp(newOtp);

    // Track which inputs are filled for styling
    const newFilledIndices = new Set(filledIndices);
    if (cleanText) {
      newFilledIndices.add(index);
    } else {
      newFilledIndices.delete(index);
    }
    setFilledIndices(newFilledIndices);

    // Auto-navigate between input fields
    if (cleanText && index < OTP_LENGTH - 1) {
      setFocusedIndex(index + 1);
      inputRefs.current[index + 1]?.focus();
    } else if (!cleanText && index > 0) {
      setFocusedIndex(index - 1);
      inputRefs.current[index - 1]?.focus();
    }

    // Auto-verify when all digits are entered
    if (newOtp.every(digit => digit !== '')) {
      safeHapticNotification('success');
      setTimeout(() => {
        handleVerify();
      }, 300);
    }
  };

  // Parses pasted OTP string and fills input fields appropriately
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

  // Handles backspace key press for proper navigation between inputs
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

  // Verifies OTP with server and handles authentication flow
  const handleVerify = async () => {
    setErrors({});
    
    // Validate OTP format and completeness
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
      
      // Provide error feedback for validation failures
      safeHapticNotification('error');
      animateShake();
      return;
    }

    setLoading(true);
    
    try {
      const code = otp.join("");
      const fullPhoneNumber = `${countryCode.replace("+", "")}${phoneNumber}`;
      const res = await verifyOtp(currentVerificationId, fullPhoneNumber, code);
      
      if (res?.data?.verified && res?.data?.access) {
        // Success haptic feedback and animation
        safeHapticNotification('success');
        animateSuccess();
        
        // Store authentication tokens securely
        await SecureStore.setItemAsync("accessToken", res.data.access);
        await SecureStore.setItemAsync("refreshToken", res.data.refresh);
        await SecureStore.setItemAsync("userId", String(res.data.user));

        // Update authentication context
        await signIn(res.data.access);
        
        // Navigate to success screen with animation delay
        setTimeout(() => {
          navigation.navigate("VerificationSuccessScreen", { phoneNumber });
        }, 1000);
      } else {
        // Handle server-side OTP validation errors
        const errorMessage = res?.data?.message || "Invalid OTP";
        setErrors({ otp: errorMessage });
        
        // Differentiate between OTP errors and other server issues
        if (errorMessage.toLowerCase().includes('invalid') || 
            errorMessage.toLowerCase().includes('incorrect') ||
            errorMessage.toLowerCase().includes('wrong') ||
            errorMessage.toLowerCase().includes('expired')) {
          safeHapticNotification('error');
          animateShake();
        } else {
          // Gentle feedback for non-OTP server errors
          safeHapticNotification('warning');
        }
      }
    } catch (err) {
      // Handle network connectivity and API errors
      setErrors({ otp: getErrorMessage(err) || "Verification failed. Please try again." });
      
      // Use warning haptic for network issues (no shake animation)
      safeHapticNotification('warning');
    } finally {
      setLoading(false);
    }
  };

  // Requests a new OTP when resend timer expires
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
          <View style={{ marginBottom: 16, alignItems: "center" }}>
            <SecondaryLogo width={480} height={80} />
          </View>

          <View
            style={{
              height: 1,
              backgroundColor: "#5C5C5C",
              marginBottom: 32,
            }}
          />

          {/* Icon */}
          <View style={{ marginBottom: 24, alignItems: "center" }}>
            <MobileIcon width={115} height={115} />
          </View>

          {/* Title */}
          <Text style={[typography.heading1, { marginBottom: 12 }]}>
            OTP Verification
          </Text>
          <Text style={[typography.smallText, { marginBottom: 24 }]}>
            OTP has been sent to your mobile number
          </Text>

          {/* Label */}
          <Text style={[typography.heading2, { marginBottom: 15 }]}>
            Verification Code *
          </Text>

          {/* OTP Input Fields with Visual Feedback and Animations */}
          <View style={{ flexDirection: "row", marginBottom: 5, position: 'relative' }}>
            {otp.map((digit, index) => (
              <Animated.View
                key={index}
                style={[
                  {
                    flex: 1,
                    marginHorizontal: 3,
                  },
                  {
                    transform: [
                      { scale: scaleAnimations[index] },
                      { translateX: shakeAnimation }
                    ],
                  }
                ]}
              >
                <TextInput
                  ref={(ref: any) => {
                    if (ref) inputRefs.current[index] = ref;
                  }}
                  style={getInputStyle(index)}
                  keyboardType="numeric"
                  maxLength={6}
                  value={digit}
                  onChangeText={(text) => handleChange(text, index)}
                  onKeyPress={({ nativeEvent }: any) =>
                    handleKeyPress(nativeEvent.key, index)
                  }
                  onFocus={() => setFocusedIndex(index)}
                  onBlur={() => setFocusedIndex(-1)}
                  autoComplete="sms-otp"
                  textContentType="oneTimeCode"
                  accessibilityLabel={`OTP digit ${index + 1} of ${OTP_LENGTH}`}
                  accessibilityRole="text"
                  placeholderTextColor="#C7C7CC"
                  selectionColor="#007AFF"
                  contextMenuHidden={false}
                  selectTextOnFocus
                />
              </Animated.View>
            ))}
            
            {/* Success Overlay */}
            {isSuccess && (
              <Animated.View
                style={{
                  position: 'absolute',
                  top: 0,
                  left: 0,
                  right: 0,
                  bottom: 0,
                  backgroundColor: 'rgba(52, 199, 89, 0.1)',
                  borderRadius: 12,
                  justifyContent: 'center',
                  alignItems: 'center',
                  opacity: successAnimation,
                  transform: [
                    {
                      scale: successAnimation.interpolate({
                        inputRange: [0, 1],
                        outputRange: [0.8, 1],
                      }),
                    },
                  ],
                }}
              >
                <Text style={{
                  fontSize: 24,
                  color: '#34C759',
                  fontWeight: 'bold',
                }}>
                  ✓
                </Text>
              </Animated.View>
            )}
          </View>

          {/* Error Message */}
          {errors.otp && (
            <Text
              style={[
                typography.smallText,
                { color: "#FF2D55", marginBottom: 10 },
              ]}
            >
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
            <Text style={typography.smallText}>
              Enter 6 digit code sent to your mobile number
            </Text>
            <Text style={typography.smallText}>
              0:{timer.toString().padStart(2, "0")}
            </Text>
          </View>

          {/* Resend Link */}
          <Text style={typography.smallText}>
            Didn’t receive OTP?{" "}
            <Text
              style={{
                color: timer === 0 ? "#CF2E4E" : "#999",
              }}
              onPress={handleResendOtp}
            >
              {resending ? "Sending..." : "Resend OTP"}
            </Text>
          </Text>
        </View>

        {/* Verify Button */}
        <View style={{ marginBottom: 20 }}>
          <StyledSolidButton
            title="Verify OTP"
            onPress={handleVerify}
            loading={loading}
            disabled={otp.some((d) => !d)}
          />
        </View>
      </View>
    </KeyboardAvoidingView>
  );
};

export default OtpVerificationScreen;
