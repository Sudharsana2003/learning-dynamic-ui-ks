import React from 'react';
import { View, Modal, TouchableOpacity, Dimensions, ActivityIndicator } from 'react-native';
import GlobalText from './GlobalText';
import { MaterialIcons } from '@expo/vector-icons';
import { NetworkConnectivityPopupProps } from '@/types/components';
import { useTheme } from '../../contexts/ThemeContext';
import { useTranslation } from 'react-i18next';

const { width } = Dimensions.get('window');

const NetworkConnectivityPopup: React.FC<NetworkConnectivityPopupProps> = ({
  isVisible,
  onTryAgain,
  isRetrying = false,
}) => {
  const { colors } = useTheme();
  const { t } = useTranslation();

  return (
    <Modal visible={isVisible} transparent animationType="fade" onRequestClose={() => {}}>
      <View
        style={{
          flex: 1,
          justifyContent: 'center',
          alignItems: 'center',
          backgroundColor: 'rgba(0,0,0,0.7)',
        }}
      >
        <View
          style={{
            backgroundColor: colors.background.input,
            borderRadius: 12,
            padding: 24,
            width: width * 0.85,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          {/* Network Error Animation */}
          <View
            style={{
              width: 140,
              height: 140,
              borderRadius: 70,
              backgroundColor: colors.background.secondary,
              justifyContent: 'center',
              alignItems: 'center',
              marginBottom: 20,
            }}
          >
            <MaterialIcons name="wifi-off" size={60} color="#ff6b6b" />
          </View>

          {/* Title and Message */}
          <View style={{ alignItems: 'center', marginBottom: 24 }}>
            <GlobalText
              style={{
                fontSize: 22,
                fontFamily: 'Roboto_700Bold',
                textAlign: 'center',
                color: colors.text.primary,
                marginBottom: 8,
              }}
            >
              {t('network_connectivity_popup.title', 'No Internet Connection')}
            </GlobalText>

            <GlobalText
              style={{
                fontSize: 16,
                fontFamily: 'Roboto_400Regular',
                textAlign: 'center',
                color: colors.text.muted,
                lineHeight: 22,
              }}
            >
              {t(
                'network_connectivity_popup.message',
                'Please check your internet connection and try again.'
              )}
            </GlobalText>
          </View>

          {/* Try Again Button */}
          <TouchableOpacity
            onPress={onTryAgain}
            disabled={isRetrying}
            style={{
              backgroundColor: isRetrying ? colors.border.primary : colors.status.error,
              paddingVertical: 14,
              paddingHorizontal: 32,
              borderRadius: 8,
              width: '100%',
              flexDirection: 'row',
              justifyContent: 'center',
              alignItems: 'center',
              opacity: isRetrying ? 0.7 : 1,
            }}
          >
            {isRetrying ? (
              <ActivityIndicator size="small" color={colors.text.primary} />
            ) : (
              <>
                <MaterialIcons
                  name="refresh"
                  size={20}
                  color={colors.text.primary}
                  style={{ marginRight: 8 }}
                />
                <GlobalText
                  style={{
                    color: colors.text.primary,
                    fontSize: 16,
                    fontFamily: 'Roboto_600SemiBold',
                  }}
                >
                  {t('network_connectivity_popup.try_again', 'Try Again')}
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
