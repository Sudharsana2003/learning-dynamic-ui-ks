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
import { useNavigation } from "@react-navigation/native";
import * as SecureStore from "expo-secure-store";
import { updateUserLanguages, getLanguages } from "../api/auth";
import { Language } from "../types/language";
import { typography } from "theme/typography";

import GlobeIcon from "@assets/audioSelection/globe-icon.svg";
import TickIcon from "@assets/audioSelection/tick icon.svg";
import InfoIcon from "@assets/audioSelection/info-icon.svg";

export default function SelectLanguageScreen() {
  const [selectedLanguages, setSelectedLanguages] = useState<string[]>([]);
  const [loading, setLoading] = useState(false);
  const [languages, setLanguages] = useState<Language[]>([]);
  const [fetchingLanguages, setFetchingLanguages] = useState(true);
  const navigation = useNavigation<any>();

  useEffect(() => {
    const fetchLanguages = async () => {
    try {
      setFetchingLanguages(true);
      const response = await getLanguages();
      setLanguages(response.data);
    } catch (error) {
      console.error("Failed to fetch languages:", error);
      Alert.alert("Error", "Failed to load languages. Please try again.");
    } finally {
      setFetchingLanguages(false);
    }
  };
    fetchLanguages();
  }, []);
  

  const toggleLanguageSelection = (languageCode: string) => {
    setSelectedLanguages(prev => {
      if (prev.includes(languageCode)) {
        return prev.filter(code => code !== languageCode);
      } else {
        return [...prev, languageCode];
      }
    });
  };

  const handleContinue = async () => {
    if (selectedLanguages.length === 0) {
      Alert.alert("Selection Required", "Please select at least one language.");
      return;
    }
    
    try {
      setLoading(true);
      await updateUserLanguages(selectedLanguages);
      await SecureStore.setItemAsync("userLanguages", JSON.stringify(selectedLanguages));
      navigation.navigate("Home");
    } catch (error) {
      console.error(error);
      Alert.alert("Error", "Failed to update languages. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  if (fetchingLanguages) {
    return (
      <View style={{ flex: 1, backgroundColor: "#1C1C1E", justifyContent: "center", alignItems: "center" }}>
        <ActivityIndicator size="large" color="#007AFF" />
        <Text style={[typography.bodyText, { marginTop: 16, color: "#aaa" }]}>Loading languages...</Text>
      </View>
    );
  }

  return (
    <View
      style={{
        flex: 1,
        backgroundColor: "#1C1C1E",
        paddingHorizontal: 20,
        paddingTop: 60,
      }}
    >
      {/* Top scrollable content */}
      <ScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{ paddingBottom: 100 }}
        showsVerticalScrollIndicator={false}
      >
        {/* Header */}
        <View style={{ alignItems: "center", marginBottom: 32 }}>
          <View
            style={{
              borderRadius: 40,
              padding: 12,
            }}
          >
            <GlobeIcon width={50} height={50} />
          </View>

          <Text style={[typography.heading2, { marginTop: 16, fontSize: 24 }]}>
            Select Language
          </Text>

          <Text
            style={[
              typography.smallText,
              {
                textAlign: "center",
                color: "#aaa",
                marginTop: 8,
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
            const isSelected = selectedLanguages.includes(lang.code);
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
          backgroundColor: "#1C1C1E",
          marginBottom: 50,
        }}
      >
        <StyledSolidButton
          title="Continue"
          onPress={handleContinue}
          loading={loading}
          disabled={selectedLanguages.length === 0}
        />

        <View
          style={{
            flexDirection: "row",
            alignItems: "center",
            justifyContent: "center",
            marginTop: 12,
          }}
        >
          <InfoIcon width={12} height={12} style={{ marginRight: 6 }} />
          <Text
            style={[
              typography.smallText,
              {
                color: "#6C6C70",
                fontSize: 12,
              },
            ]}
          >
            Audio languages can be changed anytime in Settings.
          </Text>
        </View>
      </View>
    </View>
  );
}
