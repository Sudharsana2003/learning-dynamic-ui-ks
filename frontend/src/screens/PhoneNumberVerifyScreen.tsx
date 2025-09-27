import React, { useState } from "react";
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  KeyboardAvoidingView,
  Platform,
  FlatList,
  Keyboard,
} from "react-native";
import StyledSolidButton from "../components/StyledSolidButton";
import { useNavigation } from "@react-navigation/native";
import SecondaryLogo from "@assets/loginVerification/Secondary-logo.svg";
import { typography } from "theme/typography";
import { checkUserExists, sendOtp } from "../api/auth";
import { phoneNumberSchema } from "../schemas/validationSchemas";
import { getErrorMessage } from "utils/error.";
import DownArrowIcon from "@assets/loginVerification/downArrow.svg";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { useTranslation } from "react-i18next";
import { useAuthAnalytics } from "../hooks/useAnalytics";
import AnalyticsService from "../services/AnalyticsService";

const COUNTRY_CODES = [
  { code: "IN", name: "India", dial_code: "+91" },
  { code: "US", name: "United States", dial_code: "+1" },
  { code: "GB", name: "United Kingdom", dial_code: "+44" },
  { code: "AE", name: "United Arab Emirates", dial_code: "+971" },
  { code: "AU", name: "Australia", dial_code: "+61" },
];

const PhoneNumberVerifyScreen: React.FC = () => {
  const navigation = useNavigation<any>();
  const { t } = useTranslation();
  const [phone, setPhone] = useState("");
  const [callingCode, setCallingCode] = useState("+91");
  const [modalVisible, setModalVisible] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errors, setErrors] = useState<{ phone?: string }>({});
  
  // Initialize analytics
  const { logLoginAttempt } = useAuthAnalytics();

  const handleContinue = async () => {
    Keyboard.dismiss();
    setErrors({});
    console.log(
      "verify_btn typeof In continue",
      typeof t("otp_verification_screen.verify_otp_button"),
      t("otp_verification_screen.verify_otp_button")
    );
    try {
      await phoneNumberSchema.validate(
        { phone, callingCode },
        { abortEarly: false }
      );
    } catch (err: any) {
      const fieldErrors: Record<string, string> = {};
      err.inner.forEach((e: any) => {
        if (e.path && !fieldErrors[e.path]) {
          fieldErrors[e.path] = e.message;
        }
      });
      setErrors(fieldErrors);
      return;
    }

    setLoading(true);
    try {
      const fullPhoneNumber = `${callingCode.replace("+", "")}${phone}`;
      const res = await checkUserExists(fullPhoneNumber);
      
      if (res.data.exists) {
        // Track existing user login attempt
        logLoginAttempt('phone', true);
        
        const SendOTPRes = await sendOtp(callingCode.replace("+", ""), phone);
        navigation.navigate("OtpVerificationScreen", {
          verificationId: String(SendOTPRes?.data?.data?.verificationId),
          phoneNumber: phone,
          countryCode: callingCode,
        });
      } else {
        // Track new user registration flow start
        AnalyticsService.logEvent('registration_flow_start', {
          registration_method: 'phone',
          phone_country_code: callingCode,
          flow_step: 'phone_verification'
        });
        
        await AsyncStorage.setItem("isNewUser", "true");
        navigation.navigate("AddUserInfoScreen", {
          phoneNumber: phone,
          countryCode: callingCode,
        });
      }
    } catch (err) {
      setErrors({
        phone:
          getErrorMessage(err) ||
          t("phone_number_verify_screen.unable_to_verify_phone"),
      });
    } finally {
      setLoading(false);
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
          <View style={{ marginBottom: 16, alignItems: "center" }}>
            <SecondaryLogo width={480} height={80} />
          </View>

          <View
            style={{
              height: 1,
              backgroundColor: "#929596",
              marginBottom: 32,
            }}
          />

          <Text style={[typography.heading1, { marginBottom: 12 }]}>
            {t("phone_number_verify_screen.title")}
          </Text>
          <Text style={[typography.bodyText, { marginBottom: 16 }]}>
            {t("phone_number_verify_screen.subtitle")}
          </Text>

          <View
            style={{
              flexDirection: "row",
              alignItems: "center",
              borderWidth: 1,
              borderColor: errors.phone ? "#FF2D55" : "#929596",
              borderRadius: 8,
              backgroundColor: "#fff",
              height: 50,
            }}
          >
            <TouchableOpacity
              style={{
                flexDirection: "row",
                alignItems: "center",
                paddingHorizontal: 10,
                height: 47,
              }}
              onPress={() => setModalVisible(!modalVisible)}
            >
              <Text style={[typography.bodyText, { color: "#000" }]}>
                {callingCode}
              </Text>
              <DownArrowIcon
                width={14}
                height={14}
                color="#5C5C5C"
                style={{ marginLeft: 6 }}
              />
            </TouchableOpacity>

            <View
              style={{ width: 1, backgroundColor: "#929596", height: "60%" }}
            />

            <TextInput
              style={{
                flex: 1,
                paddingHorizontal: 10,
                fontSize: 16,
              }}
              placeholder={t(
                "phone_number_verify_screen.mobile_number_placeholder"
              )}
              placeholderTextColor="#999"
              keyboardType="phone-pad"
              value={phone}
              onChangeText={setPhone}
            />
          </View>

          {errors.phone && (
            <Text
              style={[
                typography.smallText,
                { color: "#FF2D55", marginTop: 12 },
              ]}
            >
              {errors.phone}
            </Text>
          )}

          {modalVisible && (
            <View
              style={{
                backgroundColor: "#fff",
                borderRadius: 10,
                borderWidth: 1,
                borderColor: "#ccc",
                maxHeight: 200,
                marginTop: 5,
              }}
            >
              <FlatList
                data={COUNTRY_CODES}
                keyExtractor={(item) => item.code}
                renderItem={({ item }) => (
                  <TouchableOpacity
                    style={{
                      paddingVertical: 10,
                      paddingHorizontal: 12,
                      borderBottomWidth: 1,
                      borderBottomColor: "#eee",
                    }}
                    onPress={() => {
                      setCallingCode(item.dial_code);
                      setModalVisible(false);
                    }}
                  >
                    <Text style={[typography.bodyText, { color: "#000" }]}>
                      {item.name} ({item.dial_code})
                    </Text>
                  </TouchableOpacity>
                )}
              />
            </View>
          )}
        </View>

        <View style={{ marginBottom: 20 }}>
          <StyledSolidButton
            title={"Continue"}
            onPress={handleContinue}
            loading={loading}
            disabled={!phone}
          />
        </View>
      </View>
    </KeyboardAvoidingView>
  );
};

export default PhoneNumberVerifyScreen;
