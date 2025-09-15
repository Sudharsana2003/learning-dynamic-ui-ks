import React, { useState } from "react";
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  KeyboardAvoidingView,
  Platform,
  FlatList,
  ActivityIndicator,
  Keyboard,
} from "react-native";
import { parsePhoneNumberFromString } from 'libphonenumber-js';
import StyledSolidButton from "../components/StyledSolidButton";
import { useNavigation } from "@react-navigation/native";
import SecondaryLogo from "@assets/loginVerification/Secondary-logo.svg";
import { typography } from "theme/typography";
import { AntDesign } from "@expo/vector-icons";
import { checkUserExists, sendOtp } from "../api/auth";
import { phoneNumberSchema } from "../schemas/validationSchemas";
import { getErrorMessage } from "utils/error.";

const COUNTRY_CODES = [
  { code: "IN", name: "India", dial_code: "+91", iso: "IN" },
  { code: "US", name: "United States", dial_code: "+1", iso: "US" },
  { code: "GB", name: "United Kingdom", dial_code: "+44", iso: "GB" },
  { code: "AE", name: "United Arab Emirates", dial_code: "+971", iso: "AE" },
  { code: "AU", name: "Australia", dial_code: "+61", iso: "AU" },
];

const PhoneNumberVerifyScreen: React.FC = () => {
  const navigation = useNavigation<any>();
  const [phone, setPhone] = useState("");
  const [callingCode, setCallingCode] = useState("+91");
  const [selectedCountry, setSelectedCountry] = useState(COUNTRY_CODES[0]); // Default to India
  const [modalVisible, setModalVisible] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errors, setErrors] = useState<{ phone?: string }>({});

  const handleContinue = async () => {
    Keyboard.dismiss();
    setErrors({});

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
        const SendOTPRes = await sendOtp(callingCode.replace("+", ""), phone);
        navigation.navigate("OtpVerificationScreen", {
          verificationId: String(SendOTPRes?.data?.data?.verificationId),
          phoneNumber: phone,
          countryCode: callingCode,
        });
      } else {
        navigation.navigate("AddUserInfoScreen", {
          phoneNumber: phone,
          countryCode: callingCode,
        });
      }
    } catch (err) {
      setErrors({
        phone: getErrorMessage(err) || "Unable to verify phone number",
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
            Enter your mobile number
          </Text>
          <Text style={[typography.bodyText, { marginBottom: 16 }]}>
            To send important updates & verify your identity
          </Text>

          {/* Input Row */}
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
            {/* Country Picker */}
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
              <AntDesign
                name="down"
                size={14}
                color="#5C5C5C"
                style={{ marginLeft: 6 }}
              />
            </TouchableOpacity>

            {/* Divider */}
            <View
              style={{ width: 1, backgroundColor: "#929596", height: "60%" }}
            />

            {/* Phone Input */}
            <TextInput
              style={{
                flex: 1,
                paddingHorizontal: 10,
                fontSize: 16,
              }}
              placeholder="Mobile number"
              placeholderTextColor="#999"
              keyboardType="phone-pad"
              textContentType="telephoneNumber"
              autoComplete="tel"
              value={phone}
              onChangeText={(text) => {
                // Allow digits and + symbol
                const cleaned = text.replace(/[^0-9+]/g, "");
                
                try {
                  // Handle case where user types full international number
                  // e.g., +917373072285 when +91 is already selected
                  let processedInput = cleaned;
                  
                  // If input starts with +, try to parse it as international number
                  if (cleaned.startsWith('+')) {
                    const phoneNumber = parsePhoneNumberFromString(cleaned);
                    if (phoneNumber && phoneNumber.isValid()) {
                      // Extract just the national number
                      setPhone(phoneNumber.nationalNumber);
                      return;
                    }
                  }
                  
                  // If input starts with the selected country code (without +)
                  const selectedCountryCode = selectedCountry.dial_code.replace('+', '');
                  if (cleaned.startsWith(selectedCountryCode)) {
                    // Remove the country code from input since it's already in dropdown
                    processedInput = cleaned.slice(selectedCountryCode.length);
                  }
                  
                  // Try to parse with selected country context
                  const fullNumber = `${selectedCountry.dial_code}${processedInput}`;
                  const phoneNumber = parsePhoneNumberFromString(fullNumber);
                  
                  if (phoneNumber && phoneNumber.isValid()) {
                    // Use the national number (without country code)
                    setPhone(phoneNumber.nationalNumber);
                  } else {
                    // Fallback: use processed input (cleaned, country code removed)
                    setPhone(processedInput);
                  }
                } catch (error) {
                  // If all parsing fails, just use digits without country code
                  const selectedCountryCode = selectedCountry.dial_code.replace('+', '');
                  let fallback = cleaned.replace(/^\+/, ''); // Remove leading +
                  
                  // Remove country code if it appears at the start
                  if (fallback.startsWith(selectedCountryCode)) {
                    fallback = fallback.slice(selectedCountryCode.length);
                  }
                  
                  setPhone(fallback);
                }
              }}
              returnKeyType="done"
              onSubmitEditing={() => {
                if (phone) {
                  handleContinue();
                }
              }}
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

          {/* Modal List */}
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
                      setSelectedCountry(item);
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

        {/* Continue Button */}
        <View style={{ marginBottom: 20 }}>
          <StyledSolidButton
            title="Continue"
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
