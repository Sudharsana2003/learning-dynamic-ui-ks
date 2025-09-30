import React, { useState, useEffect } from "react";
import {
  View,
  Text,
  ImageBackground,
  TouchableOpacity,
  ActivityIndicator,
  Alert,
  ScrollView,
} from "react-native";
import StyledSolidButton from "../components/StyledSolidButton";
import { useNavigation, useRoute } from "@react-navigation/native";
import { CommonActions } from "@react-navigation/native";
import { updateUserLanguage, getLanguages } from "../api/auth";
import { useUserPreferences } from "../contexts/UserPreferencesContext";
import { Language } from "../types/language";
import { typography } from "theme/typography";
import { getUserProfile } from "../api/user";
import GlobeIcon from "@assets/audioSelection/globe-icon.svg";
import TickIcon from "@assets/audioSelection/tick icon.svg";
import InfoIcon from "@assets/audioSelection/info-icon.svg";

export default function SelectLanguageScreen() {
  const [selectedLanguage, setSelectedLanguage] = useState<string>("ta");
  const [loading, setLoading] = useState(false);
  const [languages, setLanguages] = useState<Language[]>([]);
  const [fetchingLanguages, setFetchingLanguages] = useState(true);
  const navigation = useNavigation<any>();
  const route = useRoute<any>();

  const fromSettings = route.params?.fromSettings || false;

  // Use preferences context for consistent language management
  const {
    selectedLanguage: currentLanguage,
    setSelectedLanguage: setUserLanguage,
  } = useUserPreferences();

  useEffect(() => {
    const fetchLanguagesAndCurrentSelection = async () => {
      try {
        setFetchingLanguages(true);

        const languagesResponse = await getLanguages();
        setLanguages(languagesResponse.data);

        if (fromSettings) {
          try {
            const profileResponse = await getUserProfile();
            const currentAudioLanguage = profileResponse.data.audio_language;

            if (currentAudioLanguage?.code) {
              setSelectedLanguage(currentAudioLanguage.code);
            } else {
              setSelectedLanguage(currentLanguage || "ta");
            }
          } catch (profileError) {
            console.error("Failed to fetch user profile:", profileError);
            setSelectedLanguage(currentLanguage || "ta");
          }
        }
      } catch (error) {
        console.error("Failed to fetch languages:", error);
        Alert.alert("Error", "Failed to load languages. Please try again.");
      } finally {
        setFetchingLanguages(false);
      }
    };

    fetchLanguagesAndCurrentSelection();
  }, [fromSettings, currentLanguage]);

  const toggleLanguageSelection = (languageCode: string) => {
    setSelectedLanguage(languageCode);
  };

  const handleContinue = async () => {
    if (!selectedLanguage) {
      Alert.alert("Selection Required", "Please select a language.");
      return;
    }

    try {
      setLoading(true);
      await updateUserLanguage(selectedLanguage);

      // Update user preferences context (handles AsyncStorage automatically)
      await setUserLanguage(selectedLanguage);

      if (fromSettings) {
        navigation.goBack();
      } else {
        // Reset navigation stack to prevent going back to verification screens
        navigation.dispatch(
          CommonActions.reset({
            index: 0,
            routes: [{ name: "Root" }],
          })
        );
      }
    } catch (error) {
      console.error(error);
      Alert.alert("Error", "Failed to update language. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  if (fetchingLanguages) {
    return (
      <View
        style={{
          flex: 1,
          backgroundColor: "#1C1C1E",
          justifyContent: "center",
          alignItems: "center",
        }}
      >
        <ActivityIndicator size="large" color="#007AFF" />
        <Text style={[typography.bodyText, { marginTop: 16, color: "#aaa" }]}>
          Loading languages...
        </Text>
      </View>
    );
  }

  return (
    <View
      style={{ flex: 1, backgroundColor: "#212121", paddingHorizontal: 34 }}
    >
      {/* Top scrollable content */}
      <ScrollView
        style={{ marginTop: 30 }}
        showsVerticalScrollIndicator={false}
      >
        {/* Header */}
        <View style={{ alignItems: "center", marginBottom: 32 }}>
          <GlobeIcon width={59} height={59} />
          <Text style={[typography.heading1, { marginTop: 16 }]}>
            Select Language
          </Text>

          <Text
            style={[
              typography.bodyText,
              {
                textAlign: "center",
                marginTop: 18,
                paddingHorizontal: 16,
              },
            ]}
          >
            This will be the language used for audio playback in stories and
            shows
          </Text>
        </View>

        {/* Language Grid */}
        <View
          style={{
            flexDirection: "row",
            flexWrap: "wrap",
            justifyContent: "space-between",
            marginTop: 50,
          }}
        >
          {languages.map((lang) => {
            const isSelected = selectedLanguage === lang.code;
            return (
              <TouchableOpacity
                key={lang.code}
                onPress={() => toggleLanguageSelection(lang.code)}
                style={{
                  width: "48%",
                  height: 140,
                  borderRadius: 12,
                  overflow: "hidden",
                  marginBottom: 16,
                  position: "relative",
                }}
              >
                {lang.image ? (
                  <ImageBackground
                    source={{ uri: lang.image }}
                    resizeMode="cover"
                    style={{
                      flex: 1,
                      justifyContent: "flex-end",
                      padding: 10,
                    }}
                    imageStyle={{ borderRadius: 12 }}
                  >
                    <View>
                      <Text style={typography.bodyText}>{lang.name}</Text>
                      <Text style={[typography.smallText, { color: "#ddd" }]}>
                        {lang.native_name}
                      </Text>
                    </View>
                  </ImageBackground>
                ) : (
                  <View
                    style={{
                      flex: 1,
                      justifyContent: "flex-end",
                      padding: 10,
                      backgroundColor: "#2C2C2E",
                      borderRadius: 12,
                    }}
                  >
                    <View>
                      <Text style={typography.bodyText}>{lang.name}</Text>
                      <Text style={[typography.smallText, { color: "#ddd" }]}>
                        {lang.native_name}
                      </Text>
                    </View>
                  </View>
                )}

                {isSelected && (
                  <View
                    style={{
                      position: "absolute",
                      top: 8,
                      right: 8,
                      backgroundColor: "white",
                      borderRadius: 20,
                      padding: 2,
                    }}
                  >
                    <TickIcon width={18} height={18} />
                  </View>
                )}
              </TouchableOpacity>
            );
          })}
        </View>
      </ScrollView>

      {/* Fixed Bottom Section */}
      <View
        style={{
          paddingBottom: 24,
          backgroundColor: "#212121",
          marginBottom: 50,
        }}
      >
        <StyledSolidButton
          title={fromSettings ? "Save" : "Continue"}
          onPress={handleContinue}
          loading={loading}
          disabled={!selectedLanguage}
        />

        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "center",
            marginTop: 12,
          }}
        >
          <InfoIcon width={19} height={19} style={{ marginRight: 6 }} />
          <Text
            style={[
              typography.smallText,
              {
                color: "#5C5C5C",
                fontSize: 12,
              },
            ]}
          >
            Audio language can be changed anytime in Settings.
          </Text>
        </View>
      </View>
    </View>
  );
}
