import React, { useState } from "react";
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
import DateTimePicker from "@react-native-community/datetimepicker";
import { AntDesign } from "@expo/vector-icons";
import SecondaryLogo from "@assets/loginVerification/Secondary-logo.svg";
import { typography } from "theme/typography";
import { sendOtp } from "api/auth";
import { getErrorMessage } from "utils/error.";
import { addUserInfoSchema } from "../schemas/validationSchemas";

const AddUserInfoScreen: React.FC = () => {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const { phoneNumber, countryCode } = route.params;

  const [loading, setLoading] = useState(false);
  const [errors, setErrors] = useState<{ fullName?: string; dob?: string }>({});

  const [fullName, setFullName] = useState("");
  const [dob, setDob] = useState("");
  const [showDatePicker, setShowDatePicker] = useState(false);

  const handleContinue = async () => {
    setErrors({});
    try {
      // Frontend validation
      await addUserInfoSchema.validate({ fullName, dob }, { abortEarly: false });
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
      // Backend request
      const SendOTPRes = await sendOtp(
        countryCode.replace("+", ""),
        phoneNumber,
        fullName,
        dob
      );
      navigation.navigate("OtpVerificationScreen", {
        verificationId: String(SendOTPRes?.data?.data?.verificationId),
        phoneNumber,
        countryCode
      });
    } catch (err) {
      // Backend error message displayed under the relevant field (dob here)
      setErrors((prev) => ({
        ...prev,
        dob: getErrorMessage(err) || "Something went wrong",
      }));
    } finally {
      setLoading(false);
    }
  };

  const onDateChange = (event: any, selectedDate?: Date) => {
    setShowDatePicker(false);
    if (selectedDate) {
      const day = String(selectedDate.getDate()).padStart(2, "0");
      const month = String(selectedDate.getMonth() + 1).padStart(2, "0");
      const year = selectedDate.getFullYear();
      setDob(`${day}/${month}/${year}`);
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

          <Text style={[typography.bodyText, { fontSize: 24, marginBottom: 10 }]}>
            Tell us a bit about you
          </Text>
          <Text style={[typography.smallText, { marginBottom: 20 }]}>
            So we can tailor your experience
          </Text>

          {/* Full Name */}
          <Text style={[typography.heading2, { marginBottom: 8 }]}>Full Name</Text>
          <TextInput
            style={{
              backgroundColor: "#fff",
              borderRadius: 6,
              padding: 12,
              marginBottom: errors.fullName ? 5 : 20,
              fontSize: 16,
              color: "#1E1E1E",
              borderWidth: errors.fullName ? 1 : 0,
              borderColor: errors.fullName ? "red" : "transparent",
            }}
            placeholder="Enter your full name"
            placeholderTextColor="#999"
            value={fullName}
            onChangeText={(text) => setFullName(text)}
          />
          {errors.fullName && (
            <Text style={{ color: "red", fontSize: 12, marginBottom: 15 }}>
              {errors.fullName}
            </Text>
          )}

          {/* DOB */}
          <Text style={[typography.heading2, { marginBottom: 8 }]}>Birth of date</Text>
          <View
            style={{
              flexDirection: "row",
              alignItems: "center",
              backgroundColor: "#fff",
              borderRadius: 6,
              borderWidth: 1,
              borderColor: errors.dob ? "red" : "#ddd",
              height: 50,
              marginBottom: errors.dob ? 5 : 10,
              overflow: "hidden",
            }}
          >
            <TextInput
              style={{
                flex: 1,
                paddingHorizontal: 12,
                fontSize: 16,
                color: "#1E1E1E",
              }}
              placeholder="DD/MM/YYYY"
              placeholderTextColor="#999"
              keyboardType="numeric"
              value={dob}
              onChangeText={(text) => setDob(text)}
              maxLength={10}
            />
            <TouchableOpacity
              style={{
                paddingHorizontal: 12,
                height: "100%",
                justifyContent: "center",
                alignItems: "center",
              }}
              onPress={() => setShowDatePicker(true)}
            >
              <AntDesign name="calendar" size={18} color="#555" />
            </TouchableOpacity>
          </View>
          {errors.dob && (
            <Text style={{ color: "red", fontSize: 12, marginBottom: 15 }}>
              {errors.dob}
            </Text>
          )}

          {showDatePicker && (
            <DateTimePicker
              value={dob ? new Date(dob.split("/").reverse().join("-")) : new Date()}
              mode="date"
              display={Platform.OS === "ios" ? "spinner" : "default"}
              maximumDate={new Date()}
              onChange={onDateChange}
            />
          )}
        </View>

        {/* Continue */}
        <TouchableOpacity
          style={{
            backgroundColor: !fullName || !dob ? "#999" : "#E53935",
            paddingVertical: 14,
            borderRadius: 6,
            alignItems: "center",
            marginBottom: 20,
          }}
          onPress={handleContinue}
          disabled={loading || !fullName || !dob}
        >
          {loading ? (
            <ActivityIndicator color="#fff" />
          ) : (
            <Text style={{ color: "#fff", fontSize: 16, fontWeight: "bold" }}>
              Continue
            </Text>
          )}
        </TouchableOpacity>
      </View>
    </KeyboardAvoidingView>
  );
};

export default AddUserInfoScreen;
