import React, { useState } from "react";
import {
  View,
  Text,
  ImageBackground,
  TouchableOpacity,
  ActivityIndicator,
  Alert,
  ScrollView,
} from "react-native";
import { useNavigation } from "@react-navigation/native";
import * as SecureStore from "expo-secure-store";
import { updateUserLanguage } from "../api/auth";
import { LANGUAGES, LanguageCode } from "../manualData/language";
import { typography } from "theme/typography";

import GlobeIcon from "@assets/audioSelection/globe-icon.svg";
import TickIcon from "@assets/audioSelection/tick icon.svg";
import InfoIcon from "@assets/audioSelection/info-icon.svg";

export default function SelectLanguageScreen() {
  const [selected, setSelected] = useState<LanguageCode | null>(null);
  const [loading, setLoading] = useState(false);
  const navigation = useNavigation<any>();

  const handleContinue = async () => {
    if (!selected) return;
    try {
      setLoading(true);
      await updateUserLanguage(selected);
      await SecureStore.setItemAsync("userLanguage", selected);
      navigation.navigate("VideoFeed");
    } catch (error) {
      console.error(error);
    } finally {
      setLoading(false);
    }
  };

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
          {LANGUAGES.map((lang) => (
            <TouchableOpacity
              key={lang.id}
              onPress={() => setSelected(lang.id as LanguageCode)}
              style={{
                width: "48%",
                height: 140,
                borderRadius: 12,
                overflow: "hidden",
                marginBottom: 16,
                position: "relative",
              }}
            >
              <ImageBackground
                source={lang.image}
                resizeMode="cover"
                style={{
                  flex: 1,
                  justifyContent: "flex-end",
                  padding: 10,
                }}
                imageStyle={{ borderRadius: 12 }}
              >
                <View>
                  <Text style={typography.bodyText}>{lang.title}</Text>
                  <Text style={[typography.smallText, { color: "#ddd" }]}>
                    {lang.subtitle}
                  </Text>
                </View>
              </ImageBackground>

              {selected === lang.id && (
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
          ))}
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
        <TouchableOpacity
          disabled={!selected || loading}
          onPress={handleContinue}
          style={{
            backgroundColor: "#E9446A",
            paddingVertical: 14,
            alignItems: "center",
            borderRadius: 8,
            opacity: !selected || loading ? 0.5 : 1,
          }}
        >
          {loading ? (
            <ActivityIndicator color="#fff" />
          ) : (
            <Text style={typography.bodyText}>Continue</Text>
          )}
        </TouchableOpacity>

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
            Audio language can be changed anytime in Settings.
          </Text>
        </View>
      </View>
    </View>
  );
}
