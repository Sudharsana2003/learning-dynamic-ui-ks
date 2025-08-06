import React, { useState } from "react";
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  KeyboardAvoidingView,
  Platform,
  Alert,
  Modal,
  FlatList,
  StyleSheet,
  Keyboard,
} from "react-native";
import { useNavigation } from "@react-navigation/native";
import SecondaryLogo from "@assets/loginVerification/Secondary-logo.svg";
import { typography } from "theme/typography";
import { AntDesign } from "@expo/vector-icons";
import { checkUserExists, sendOtp } from "../api/auth";

const COUNTRY_CODES = [
  { code: "IN", name: "India", dial_code: "+91" },
  { code: "US", name: "United States", dial_code: "+1" },
  { code: "GB", name: "United Kingdom", dial_code: "+44" },
  { code: "AE", name: "United Arab Emirates", dial_code: "+971" },
  { code: "AU", name: "Australia", dial_code: "+61" },
];

const PhoneNumberVerifyScreen: React.FC = () => {
  const navigation = useNavigation<any>();
  const [phone, setPhone] = useState("");
  const [callingCode, setCallingCode] = useState("+91");
  const [modalVisible, setModalVisible] = useState(false);
  const [loading, setLoading] = useState(false);

  const handleContinue = async () => {
    Keyboard.dismiss();
    if (!phone) {
      Alert.alert("Error", "Please enter your mobile number");
      return;
    }

    try {
      setLoading(true);
      const res = await checkUserExists(phone);
      if (res.data.exists) {
        const SendOTPRes = await sendOtp(callingCode.replace("+", ""), phone);
        navigation.navigate("OtpVerificationScreen", {
          verificationId: String(SendOTPRes?.data?.data?.verificationId),
          phoneNumber: phone
        });
      } else {
        navigation.navigate("AddUserInfoScreen", {
          phoneNumber: phone,
          countryCode: callingCode,
        });
      }
    } catch (err) {
      console.error(err);
      Alert.alert("Error", "Unable to check user.");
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
      keyboardVerticalOffset={Platform.OS === "ios" ? 100 : 0}
    >
      <View style={{ flex: 1, justifyContent: "space-between" }}>
        {/* Top Content */}
        <View>
          {/* Logo */}
          <View style={{ marginBottom: 20, alignItems: "center" }}>
            <SecondaryLogo width={480} height={80} />
          </View>

          {/* Horizontal line */}
          <View
            style={{
              height: 1,
              backgroundColor: "rgba(255,255,255,0.2)",
              marginBottom: 30,
            }}
          />

          {/* Title */}
          <Text
            style={[typography.bodyText, { fontSize: 24, marginBottom: 10 }]}
          >
            Enter your mobile number
          </Text>
          <Text style={[typography.smallText, { marginBottom: 20 }]}>
            To send important updates & verify your identity
          </Text>

          {/* Input Row */}
          <View
            style={{
              flexDirection: "row",
              alignItems: "center",
              borderWidth: 1,
              borderColor: "#444",
              borderRadius: 8,
              backgroundColor: "#fff",
              height: 50,
            }}
          >
            {/* Country Picker */}
            <View style={{ position: "relative" }}>
              <TouchableOpacity
                style={{
                  flexDirection: "row",
                  alignItems: "center",
                  paddingHorizontal: 10,
                  height: 47,
                  backgroundColor: "#fff",
                  borderRadius: 4,
                }}
                onPress={() => setModalVisible(!modalVisible)}
              >
                <Text style={{ fontSize: 16, color: "#000" }}>
                  {callingCode}
                </Text>
                <AntDesign
                  name="down"
                  size={14}
                  color="#555"
                  style={{ marginLeft: 6 }}
                />
              </TouchableOpacity>

              {modalVisible && (
                <View
                  style={{
                    position: "absolute",
                    top: 52,
                    left: 0,
                    right: 0,
                    backgroundColor: "#fff",
                    borderRadius: 10,
                    borderWidth: 1,
                    borderColor: "#ccc",
                    zIndex: 999,
                    maxHeight: 200, // limit height
                    width: 300,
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
                        <Text style={{ fontSize: 16 }}>
                          {item.name} ({item.dial_code})
                        </Text>
                      </TouchableOpacity>
                    )}
                  />
                </View>
              )}
            </View>

            {/* Divider */}
            <View
              style={{ width: 1, backgroundColor: "#ccc", height: "60%" }}
            />

            {/* Phone Input */}
            <TextInput
              style={{
                flex: 1,
                paddingHorizontal: 10,
                fontSize: 16,
                fontFamily: "Roboto_400Regular",
                fontWeight: "bold",
              }}
              placeholder="Mobile number"
              placeholderTextColor="#999"
              keyboardType="phone-pad"
              value={phone}
              onChangeText={setPhone}
            />
          </View>
        </View>

        {/* Continue Button */}
        <View style={{ marginBottom: 20 }}>
          <TouchableOpacity
            style={{
              backgroundColor: "#E53935",
              paddingVertical: 14,
              borderRadius: 6,
              alignItems: "center",
            }}
            onPress={handleContinue}
            disabled={loading}
          >
            <Text style={{ color: "#fff", fontSize: 16, fontWeight: "bold" }}>
              {loading ? "Please wait..." : "Continue"}
            </Text>
          </TouchableOpacity>
        </View>
      </View>
    </KeyboardAvoidingView>
  );
};

const styles = StyleSheet.create({
  modalContainer: {
    flex: 1,
    backgroundColor: "#fff",
    padding: 20,
  },
  modalTitle: {
    fontSize: 18,
    fontWeight: "bold",
    marginBottom: 15,
  },
  listItem: {
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: "#eee",
  },
  listText: {
    fontSize: 16,
  },
  closeButton: {
    backgroundColor: "#E53935",
    padding: 12,
    borderRadius: 6,
    alignItems: "center",
    marginTop: 20,
  },
  closeText: {
    color: "#fff",
    fontSize: 16,
  },
});

export default PhoneNumberVerifyScreen;
