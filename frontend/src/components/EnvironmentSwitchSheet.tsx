import React, { useState } from 'react';
import { View, TextInput, TouchableOpacity, StyleSheet } from 'react-native';
import Modal from 'react-native-modal';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import GlobalText from './common/GlobalText';
import { useTheme } from '../contexts/ThemeContext';
import { scaleSize, getResponsiveSpacing } from '../utils/responsiveUtils';
import { SwitchableEnvironment } from '../contexts/EnvironmentSwitchContext';

const ENV_OPTIONS: { value: SwitchableEnvironment; label: string }[] = [
  ...(__DEV__ ? [{ value: 'local' as SwitchableEnvironment, label: 'Local' }] : []),
  { value: 'staging', label: 'Staging' },
  { value: 'production', label: 'Production' },
];

interface EnvironmentSwitchSheetProps {
  isVisible: boolean;
  onClose: () => void;
  onEnvironmentConfirm: (env: SwitchableEnvironment) => void;
  defaultEnvironment: SwitchableEnvironment;
}

const ENV_PASSCODE = process.env.EXPO_PUBLIC_ENV_SWITCH_PASSCODE || '1234';

const EnvironmentSwitchSheet: React.FC<EnvironmentSwitchSheetProps> = ({
  isVisible,
  onClose,
  onEnvironmentConfirm,
  defaultEnvironment,
}) => {
  const [passcode, setPasscode] = useState('');
  const [isPasswordVerified, setIsPasswordVerified] = useState(false);
  const [selectedEnvironment, setSelectedEnvironment] =
    useState<SwitchableEnvironment>(defaultEnvironment);
  const [isPasscodeIncorrect, setIsPasscodeIncorrect] = useState(false);
  const insets = useSafeAreaInsets();
  const { colors } = useTheme();

  const handleUnlock = () => {
    if (passcode === ENV_PASSCODE) {
      setIsPasswordVerified(true);
      setIsPasscodeIncorrect(false);
      setPasscode('');
    } else {
      setIsPasscodeIncorrect(true);
      setPasscode('');
    }
  };

  const handleConfirm = () => {
    onEnvironmentConfirm(selectedEnvironment);
    handleCancel();
  };

  const handleCancel = () => {
    setPasscode('');
    setIsPasswordVerified(false);
    setIsPasscodeIncorrect(false);
    setSelectedEnvironment(defaultEnvironment);
    onClose();
  };

  const renderPasscodeScreen = () => (
    <>
      <GlobalText style={[styles.title, { color: colors.text.primary }]}>
        Switch Environment
      </GlobalText>
      <TextInput
        style={[
          styles.input,
          {
            color: colors.text.primary,
            borderColor: isPasscodeIncorrect ? colors.status.error : colors.border.input,
            backgroundColor: colors.background.input,
          },
        ]}
        placeholder="Enter passcode"
        placeholderTextColor={colors.text.muted}
        secureTextEntry
        value={passcode}
        onChangeText={setPasscode}
        keyboardType="numeric"
        onSubmitEditing={handleUnlock}
      />
      {isPasscodeIncorrect && (
        <GlobalText style={[styles.errorMessage, { color: colors.status.error }]}>
          Incorrect passcode. Please try again.
        </GlobalText>
      )}
      <TouchableOpacity
        style={[styles.button, { backgroundColor: colors.button.primaryBackground }]}
        onPress={handleUnlock}
      >
        <GlobalText style={[styles.buttonText, { color: colors.button.primaryText }]}>
          Unlock
        </GlobalText>
      </TouchableOpacity>
    </>
  );

  const renderEnvironmentScreen = () => {
    const isConfirmDisabled = selectedEnvironment === defaultEnvironment;

    return (
      <>
        <GlobalText style={[styles.title, { color: colors.text.primary }]}>
          Switch Environment
        </GlobalText>
        <GlobalText style={[styles.currentEnvText, { color: colors.text.secondary }]}>
          Current:{' '}
          {ENV_OPTIONS.find((o) => o.value === defaultEnvironment)?.label ?? defaultEnvironment}
        </GlobalText>
        <View style={[styles.segmentedControl, { borderColor: colors.border.primary }]}>
          {ENV_OPTIONS.map(({ value, label }, index) => (
            <TouchableOpacity
              key={value}
              style={[
                styles.segment,
                selectedEnvironment === value && { backgroundColor: colors.ui.accent },
                index < ENV_OPTIONS.length - 1 && {
                  borderRightWidth: 1,
                  borderRightColor: colors.border.primary,
                },
              ]}
              onPress={() => setSelectedEnvironment(value)}
            >
              <GlobalText
                style={[
                  styles.segmentText,
                  { color: selectedEnvironment === value ? '#FFFFFF' : colors.text.secondary },
                ]}
              >
                {label}
              </GlobalText>
            </TouchableOpacity>
          ))}
        </View>
        <View style={styles.buttonRow}>
          <TouchableOpacity
            style={[styles.cancelButton, { borderColor: colors.border.primary }]}
            onPress={handleCancel}
          >
            <GlobalText style={[styles.cancelButtonText, { color: colors.text.primary }]}>
              Cancel
            </GlobalText>
          </TouchableOpacity>
          <TouchableOpacity
            style={[
              styles.confirmButton,
              { backgroundColor: colors.button.primaryBackground },
              isConfirmDisabled && { backgroundColor: colors.button.disabledBackground },
            ]}
            onPress={handleConfirm}
            disabled={isConfirmDisabled}
          >
            <GlobalText
              style={[
                styles.confirmButtonText,
                { color: isConfirmDisabled ? colors.text.disabled : colors.button.primaryText },
              ]}
            >
              Confirm
            </GlobalText>
          </TouchableOpacity>
        </View>
      </>
    );
  };

  return (
    <Modal
      isVisible={isVisible}
      onSwipeComplete={handleCancel}
      swipeDirection={['down']}
      style={styles.modal}
      backdropOpacity={0.5}
      onBackdropPress={handleCancel}
      animationInTiming={400}
      animationOutTiming={300}
      avoidKeyboard
    >
      <View
        style={[
          styles.container,
          {
            backgroundColor: colors.background.secondary,
            paddingBottom: insets.bottom + scaleSize(16),
          },
        ]}
      >
        <View style={[styles.handleBar, { backgroundColor: colors.border.primary }]} />
        {isPasswordVerified ? renderEnvironmentScreen() : renderPasscodeScreen()}
      </View>
    </Modal>
  );
};

const styles = StyleSheet.create({
  modal: {
    justifyContent: 'flex-end',
    margin: 0,
  },
  container: {
    borderTopLeftRadius: scaleSize(16),
    borderTopRightRadius: scaleSize(16),
    paddingHorizontal: getResponsiveSpacing(24),
    paddingTop: scaleSize(12),
  },
  handleBar: {
    width: scaleSize(40),
    height: scaleSize(4),
    borderRadius: scaleSize(2),
    alignSelf: 'center',
    marginBottom: scaleSize(20),
  },
  title: {
    fontSize: scaleSize(18),
    fontWeight: '700',
    textAlign: 'center',
    marginBottom: scaleSize(20),
  },
  input: {
    borderWidth: 1,
    borderRadius: scaleSize(8),
    paddingHorizontal: scaleSize(16),
    paddingVertical: scaleSize(12),
    fontSize: scaleSize(16),
    marginBottom: scaleSize(8),
  },
  errorMessage: {
    fontSize: scaleSize(13),
    marginBottom: scaleSize(12),
    textAlign: 'center',
  },
  button: {
    borderRadius: scaleSize(8),
    paddingVertical: scaleSize(14),
    alignItems: 'center',
    marginTop: scaleSize(8),
    marginBottom: scaleSize(8),
  },
  buttonText: {
    fontSize: scaleSize(16),
    fontWeight: '600',
  },
  currentEnvText: {
    fontSize: scaleSize(13),
    textAlign: 'center',
    marginTop: scaleSize(-12),
    marginBottom: scaleSize(20),
  },
  segmentedControl: {
    flexDirection: 'row',
    borderWidth: 1,
    borderRadius: scaleSize(8),
    overflow: 'hidden',
    marginBottom: scaleSize(24),
  },
  segment: {
    flex: 1,
    paddingVertical: scaleSize(12),
    alignItems: 'center',
  },
  segmentText: {
    fontSize: scaleSize(14),
    fontWeight: '500',
  },
  buttonRow: {
    flexDirection: 'row',
    gap: getResponsiveSpacing(12),
    marginBottom: scaleSize(8),
  },
  cancelButton: {
    flex: 1,
    borderWidth: 1,
    borderRadius: scaleSize(8),
    paddingVertical: scaleSize(14),
    alignItems: 'center',
  },
  cancelButtonText: {
    fontSize: scaleSize(16),
    fontWeight: '600',
  },
  confirmButton: {
    flex: 1,
    borderRadius: scaleSize(8),
    paddingVertical: scaleSize(14),
    alignItems: 'center',
  },
  confirmButtonText: {
    fontSize: scaleSize(16),
    fontWeight: '600',
  },
});

export default EnvironmentSwitchSheet;
