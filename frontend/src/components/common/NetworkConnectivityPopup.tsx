import React from "react";
import { View, Modal, TouchableOpacity, Dimensions, ActivityIndicator } from "react-native";
import GlobalText from './GlobalText';
import { MaterialIcons } from "@expo/vector-icons";
import { NetworkConnectivityPopupProps } from "@/types/components";

const { width } = Dimensions.get("window");

const NetworkConnectivityPopup: React.FC<NetworkConnectivityPopupProps> = ({
  isVisible,
  onTryAgain,
  isRetrying = false,
}) => {

  return (
    <Modal
      visible={isVisible}
      transparent
      animationType="fade"
      onRequestClose={() => {}}
    >
      <View
        style={{
          flex: 1,
          justifyContent: "center",
          alignItems: "center",
          backgroundColor: "rgba(0,0,0,0.7)",
        }}
      >
        <View
          style={{
            backgroundColor: "#fff",
            borderRadius: 12,
            padding: 24,
            width: width * 0.85,
            alignItems: "center",
            justifyContent: "center",
          }}
        >
          {/* Network Error Animation */}
          <View
            style={{
              width: 140,
              height: 140,
              borderRadius: 70,
              backgroundColor: "#f5f5f5",
              justifyContent: "center",
              alignItems: "center",
              marginBottom: 20,
            }}
          >
            <MaterialIcons 
              name="wifi-off" 
              size={60} 
              color="#ff6b6b" 
            />
          </View>

          {/* Title and Message */}
          <View style={{ alignItems: "center", marginBottom: 24 }}>
            <GlobalText
              style={{
                fontSize: 22,
                fontFamily: "Roboto_700Bold",
                textAlign: "center",
                color: "#333",
                marginBottom: 8,
              }}
            >
              No Internet Connection
            </GlobalText>
            
            <GlobalText
              style={{
                fontSize: 16,
                fontFamily: "Roboto_400Regular",
                textAlign: "center",
                color: "#666",
                lineHeight: 22,
              }}
            >
              Please check your internet connection and try again.
            </GlobalText>
          </View>

          {/* Try Again Button */}
          <TouchableOpacity
            onPress={onTryAgain}
            disabled={isRetrying}
            style={{
              backgroundColor: isRetrying ? "#ccc" : "#FF2D55",
              paddingVertical: 14,
              paddingHorizontal: 32,
              borderRadius: 8,
              width: "100%",
              flexDirection: "row",
              justifyContent: "center",
              alignItems: "center",
              opacity: isRetrying ? 0.7 : 1,
            }}
          >
            {isRetrying ? (
              <ActivityIndicator size="small" color="#fff" />
            ) : (
              <>
                <MaterialIcons 
                  name="refresh" 
                  size={20} 
                  color="#fff" 
                  style={{ marginRight: 8 }}
                />
                <GlobalText
                  style={{
                    color: "#fff",
                    fontSize: 16,
                    fontFamily: "Roboto_600SemiBold",
                  }}
                >
                  Try Again
                </GlobalText>
              </>
            )}
          </TouchableOpacity>
        </View>
      </View>
    </Modal>
  );
};

export default NetworkConnectivityPopup;