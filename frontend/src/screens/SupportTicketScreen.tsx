import React, { useState, useEffect } from "react";
import {
  View,
  StyleSheet,
  ScrollView,
  Pressable,
  KeyboardAvoidingView,
  Platform,
  TouchableOpacity,
} from "react-native";
import GlobalText from "../components/common/GlobalText";
import { useNavigation } from "@react-navigation/native";
import { NativeStackNavigationProp } from "@react-navigation/native-stack";
import { RootStackParamList } from "../types/navigation";
import { useTranslation } from "react-i18next";
import { typography } from "../theme/typography";
import { scaleSize } from "../utils/responsiveUtils";
import { LinearGradient } from "expo-linear-gradient";
import { trackScreenView, trackEvent } from "@/services/posthog";
import FormInput from "@/components/form/FormInput";
import FormDropdown from "@/components/form/FormDropdown";
import ImageUploader from "@/components/form/ImageUploader";
import SuccessPopup from "@/components/form/SuccessPopup";

// Icons
import LeftArrow from "@/assets/profilePage/LeftArrow.svg";
import Logo from "@/assets/topBar/Logo.svg";

type SupportTicketScreenNavigationProp =
  NativeStackNavigationProp<RootStackParamList>;

const ISSUE_CATEGORIES = [
  { label: "Account Issues", value: "account" },
  { label: "Payment & Billing", value: "payment" },
  { label: "Technical Issues", value: "technical" },
  { label: "Content Related", value: "content" },
  { label: "Feature Request", value: "feature" },
  { label: "Other", value: "other" },
];

const SupportTicketScreen = () => {
  const { t } = useTranslation();
  const navigation = useNavigation<SupportTicketScreenNavigationProp>();

  // Form state
  const [email, setEmail] = useState("");
  const [category, setCategory] = useState("");
  const [description, setDescription] = useState("");
  const [images, setImages] = useState<string[]>([]);
  const [showSuccessPopup, setShowSuccessPopup] = useState(false);

  useEffect(() => {
    (async () => {
      await trackScreenView("Support Ticket");
    })();
  }, []);

  const handleGoBack = () => {
    navigation.goBack();
  };

  const validateEmail = (emailValue: string): boolean => {
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    return emailRegex.test(emailValue);
  };

  const isFormValid = (): boolean => {
    return (
      email.trim() !== "" &&
      validateEmail(email) &&
      category !== "" &&
      description.trim() !== ""
    );
  };

  const handleSubmit = async () => {
    if (!isFormValid()) {
      return;
    }

    console.log("Submitting support ticket");
    // Track event
    await trackEvent("support_ticket_submitted", {
      category,
      has_images: images.length > 0,
      image_count: images.length,
      description_length: description.length,
    });

    // Show success popup
    setShowSuccessPopup(true);
  };

  const handleSuccessConfirm = () => {
    setShowSuccessPopup(false);
    // Reset form
    setEmail("");
    setCategory("");
    setDescription("");
    setImages([]);
    // Navigate back
    navigation.goBack();
  };

  return (
    <View style={styles.container}>
      <KeyboardAvoidingView
        behavior={Platform.OS === "ios" ? "padding" : "height"}
        style={styles.keyboardAvoid}
      >
        {/* Logo */}
        <View style={styles.logoContainer}>
          <Logo width={scaleSize(26)} height={scaleSize(36)} />
        </View>

        {/* Header */}
        <Pressable style={styles.header} onPress={handleGoBack}>
          <View style={styles.headerRow}>
            <LeftArrow width={scaleSize(8)} height={scaleSize(14)} />
            <GlobalText style={[typography.heading1, styles.title]}>
              {t("support_ticket.title", "Create Support Ticket")}
            </GlobalText>
          </View>
          <GlobalText style={styles.subtitle}>
            {t(
              "support_ticket.subtitle",
              "Get personalized help from our team"
            )}
          </GlobalText>
        </Pressable>

        {/* Form */}
        <ScrollView
          style={styles.scrollView}
          contentContainerStyle={styles.scrollContent}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
        >
          <FormInput
            label={t("support_ticket.email_label", "Email address")}
            placeholder={t(
              "support_ticket.email_placeholder",
              "Enter your email"
            )}
            value={email}
            onChangeText={setEmail}
            keyboardType="email-address"
            autoCapitalize="none"
          />

          <FormDropdown
            label={t("support_ticket.category_label", "Select Issue Category")}
            placeholder={t("support_ticket.category_placeholder", "App Issue")}
            options={ISSUE_CATEGORIES}
            value={category}
            onValueChange={setCategory}
          />

          <FormInput
            label={t("support_ticket.description_label", "Description")}
            placeholder={t(
              "support_ticket.description_placeholder",
              "Describe your issue in detail.."
            )}
            value={description}
            onChangeText={setDescription}
            multiline
            numberOfLines={6}
          />

          <ImageUploader
            label={t(
              "support_ticket.screenshot_label",
              "Upload Screenshots (Optional)"
            )}
            images={images}
            onImagesChange={setImages}
            maxImages={3}
          />

          {/* Submit Button */}
          <TouchableOpacity
            style={[
              styles.submitButton,
              !isFormValid() && styles.submitButtonDisabled,
            ]}
            onPress={handleSubmit}
            activeOpacity={0.8}
            disabled={!isFormValid()}
          >
            <LinearGradient
              colors={
                isFormValid() ? ["#CF2E4E", "#FF6B35"] : ["#4A4A4A", "#3A3A3A"]
              }
              start={{ x: 0, y: 0 }}
              end={{ x: 1, y: 0 }}
              style={styles.submitGradient}
            >
              <GlobalText style={styles.submitButtonText}>
                {t("support_ticket.submit_button", "Submit Ticket")}
              </GlobalText>
            </LinearGradient>
          </TouchableOpacity>
        </ScrollView>
      </KeyboardAvoidingView>

      {/* Success Popup */}
      <SuccessPopup
        isVisible={showSuccessPopup}
        title={t("support_ticket.success_title", "Thank you")}
        message={t(
          "support_ticket.success_message",
          "for your feedback and we will get back to you as soon as possible"
        )}
        buttonText={t("support_ticket.success_button", "Confirm")}
        onConfirm={handleSuccessConfirm}
      />
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: "#0f0f0f",
    paddingVertical: scaleSize(30),
    paddingHorizontal: scaleSize(20),
  },
  keyboardAvoid: {
    flex: 1,
  },
  logoContainer: {
    alignSelf: "flex-start",
    marginBottom: scaleSize(16),
  },
  header: {
    marginBottom: scaleSize(24),
  },
  headerRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: scaleSize(8),
  },
  title: {
    color: "#FFFFFF",
  },
  subtitle: {
    color: "#929596",
    fontSize: scaleSize(14),
    marginTop: scaleSize(8),
    marginLeft: scaleSize(16),
  },
  scrollView: {
    flex: 1,
  },
  scrollContent: {
    paddingTop: scaleSize(10),
    paddingBottom: scaleSize(40),
  },
  submitButton: {
    marginTop: scaleSize(16),
    borderRadius: scaleSize(8),
    overflow: "hidden",
  },
  submitButtonDisabled: {
    opacity: 0.7,
  },
  submitGradient: {
    paddingVertical: scaleSize(16),
    alignItems: "center",
    justifyContent: "center",
  },
  submitButtonText: {
    color: "#FFFFFF",
    fontSize: scaleSize(16),
    fontFamily: "Roboto_600SemiBold",
  },
});

export default SupportTicketScreen;
