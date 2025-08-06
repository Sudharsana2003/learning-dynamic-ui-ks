import React, { useState } from "react";
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  KeyboardAvoidingView,
  Platform,
  Alert,
} from "react-native";
import { useNavigation, useRoute } from "@react-navigation/native";
import DateTimePicker from "@react-native-community/datetimepicker";
import { AntDesign } from "@expo/vector-icons";
import SecondaryLogo from "@assets/loginVerification/Secondary-logo.svg";
import { typography } from "theme/typography";
import { sendOtp } from "api/auth";

const AddUserInfoScreen: React.FC = () => {
  const navigation = useNavigation<any>();
  const route = useRoute<any>();
  const { phoneNumber, countryCode } = route.params;
  const [loading, setLoading] = useState(false);

  const [fullName, setFullName] = useState("");
  const [dob, setDob] = useState("");
  const [showDatePicker, setShowDatePicker] = useState(false);

  const handleContinue = async () => {
    if (!fullName || !dob) {
      Alert.alert("Error", "Please enter your full name and birth date");
      return;
    }
    try {
      setLoading(true);
      const SendOTPRes = await sendOtp(
        countryCode.replace("+", ""),
        phoneNumber,
        fullName,
        dob
      );
      navigation.navigate("OtpVerificationScreen", {
        verificationId: String(SendOTPRes?.data?.data?.verificationId),
        phoneNumber: phoneNumber,
      });
    } catch (err) {
      console.error(err);
      Alert.alert("Error", "Unable to check user.");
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
        {/* Top Section */}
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

          {/* Title */}
          <Text
            style={[typography.bodyText, { fontSize: 24, marginBottom: 10 }]}
          >
            Tell us a bit about you
          </Text>
          <Text style={[typography.smallText, { marginBottom: 20 }]}>
            So we can tailor your experience
          </Text>

          {/* Full Name Label */}
          <Text style={[typography.heading2, { marginBottom: 8 }]}>
            Full Name
          </Text>
          <TextInput
            style={{
              backgroundColor: "#fff",
              borderRadius: 6,
              padding: 12,
              marginBottom: 20,
              fontFamily: "Roboto_400Regular",
              fontSize: 16,
              color: "#1E1E1E",
            }}
            placeholder="Enter your full name"
            placeholderTextColor="#999"
            value={fullName}
            onChangeText={setFullName}
          />

          {/* DOB Label */}
          <Text style={[typography.heading2, { marginBottom: 8 }]}>
            Date of Birth
          </Text>

          <View
            style={{
              flexDirection: "row",
              alignItems: "center",
              backgroundColor: "#fff",
              borderRadius: 6,
              borderWidth: 1,
              borderColor: "#ddd",
              height: 50,
              marginBottom: 10,
              overflow: "hidden",
            }}
          >
            {/* DOB Text Input for manual typing */}
            <TextInput
              style={{
                flex: 1,
                paddingHorizontal: 12,
                fontSize: 16,
                fontFamily: "Roboto_400Regular",
                color: "#1E1E1E",
              }}
              placeholder="DD/MM/YYYY"
              placeholderTextColor="#999"
              keyboardType="numeric"
              value={dob}
              onChangeText={(text) => setDob(text)}
              maxLength={10} // DD/MM/YYYY
            />

            {/* Calendar icon on the right */}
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

          {/* Date Picker */}
          {showDatePicker && (
            <DateTimePicker
              value={
                dob ? new Date(dob.split("/").reverse().join("-")) : new Date()
              }
              mode="date"
              display={Platform.OS === "ios" ? "spinner" : "default"}
              maximumDate={new Date()}
              onChange={onDateChange}
            />
          )}

          {/* Note */}
          <Text
            style={[
              typography.smallText,
              { color: "#bbb", fontSize: 12, marginTop: 5 },
            ]}
          >
            To tailor your experience appropriately (must be 13+)
          </Text>
        </View>

        {/* Continue Button */}
        <TouchableOpacity
          style={{
            backgroundColor: "#E53935",
            paddingVertical: 14,
            borderRadius: 6,
            alignItems: "center",
            marginBottom: 20,
          }}
          onPress={handleContinue}
        >
          <Text
            style={{
              color: "#fff",
              fontSize: 16,
              fontFamily: "Roboto_700Bold",
            }}
          >
            Continue
          </Text>
        </TouchableOpacity>
      </View>
    </KeyboardAvoidingView>
  );
};

export default AddUserInfoScreen;
