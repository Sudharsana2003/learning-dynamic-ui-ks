import React, { useState, useRef, useEffect } from 'react';
import {
  View,
  StyleSheet,
  Pressable,
  TouchableOpacity,
  ScrollView,
  Keyboard,
  Platform,
} from 'react-native';
import GlobalText from '../common/GlobalText';
import { scaleSize } from '../../utils/responsiveUtils';
import { useTheme } from '@/contexts/ThemeContext';

interface DropdownOption {
  label: string;
  value: string;
}

interface FormDropdownProps {
  label: string;
  placeholder?: string;
  options: DropdownOption[];
  value: string;
  onValueChange: (value: string) => void;
}

const FormDropdown: React.FC<FormDropdownProps> = ({
  label,
  placeholder = 'Choose an issue type...',
  options,
  value,
  onValueChange,
}) => {
  const { colors } = useTheme();
  const [isOpen, setIsOpen] = useState(false);
  const [keyboardVisible, setKeyboardVisible] = useState(false);
  const dropdownTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const selectedOption = options.find((opt) => opt.value === value);

  // Keyboard event listeners
  useEffect(() => {
    const keyboardDidShowListener = Keyboard.addListener(
      Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow',
      () => setKeyboardVisible(true)
    );

    const keyboardDidHideListener = Keyboard.addListener(
      Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide',
      () => setKeyboardVisible(false)
    );

    return () => {
      keyboardDidShowListener.remove();
      keyboardDidHideListener.remove();
      if (dropdownTimeoutRef.current) {
        clearTimeout(dropdownTimeoutRef.current);
      }
    };
  }, []);

  const handleToggle = () => {
    if (!isOpen) {
      // Opening dropdown
      if (keyboardVisible) {
        Keyboard.dismiss();
        const delay = Platform.OS === 'ios' ? 350 : 250;
        dropdownTimeoutRef.current = setTimeout(() => {
          setIsOpen(true);
          dropdownTimeoutRef.current = null;
        }, delay);
      } else {
        setIsOpen(true);
      }
    } else {
      setIsOpen(false);
    }
  };

  const handleSelect = (optionValue: string) => {
    onValueChange(optionValue);
    setIsOpen(false);
  };

  return (
    <View style={styles.container}>
      <GlobalText style={[styles.label, { color: colors.text.primary }]}>{label}</GlobalText>

      {/* Dropdown Field */}
      <Pressable
        style={[
          styles.dropdown,
          { backgroundColor: colors.background.input, borderColor: colors.border.primary },
        ]}
        onPress={handleToggle}
      >
        <GlobalText
          style={[
            styles.dropdownText,
            { color: colors.text.primary },
            !selectedOption && [styles.placeholder, { color: colors.text.disabled }],
          ]}
        >
          {selectedOption?.label || placeholder}
        </GlobalText>
        <ChevronIcon isOpen={isOpen} color={colors.text.primary} />
      </Pressable>

      {/* Separate Options Panel */}
      {isOpen && (
        <View
          style={[
            styles.optionsContainer,
            { backgroundColor: colors.background.input, borderColor: colors.border.primary },
          ]}
        >
          <ScrollView
            style={styles.optionsScrollView}
            keyboardShouldPersistTaps="handled"
            nestedScrollEnabled
            showsVerticalScrollIndicator={false}
          >
            {options.map((item) => (
              <TouchableOpacity
                key={item.value}
                onPress={() => handleSelect(item.value)}
                style={[styles.optionItem, item.value === value && styles.optionItemSelected]}
              >
                <GlobalText
                  style={[
                    styles.optionText,
                    { color: colors.text.primary },
                    item.value === value && styles.optionTextSelected,
                  ]}
                >
                  {item.label}
                </GlobalText>
              </TouchableOpacity>
            ))}
          </ScrollView>
        </View>
      )}
    </View>
  );
};

// Chevron icon component that rotates based on open state
const ChevronIcon = ({ isOpen, color }: { isOpen: boolean; color: string }) => (
  <View style={styles.chevron}>
    <View
      style={[styles.chevronLeft, { backgroundColor: color }, isOpen && styles.chevronLeftOpen]}
    />
    <View
      style={[styles.chevronRight, { backgroundColor: color }, isOpen && styles.chevronRightOpen]}
    />
  </View>
);

const styles = StyleSheet.create({
  container: {
    marginBottom: scaleSize(20),
    zIndex: 1000,
  },
  label: {
    fontSize: scaleSize(14),
    fontFamily: 'Roboto_500Medium',
    marginBottom: scaleSize(8),
  },
  dropdown: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderWidth: 1,
    borderRadius: scaleSize(8),
    paddingHorizontal: scaleSize(16),
    paddingVertical: scaleSize(14),
  },
  dropdownText: {
    fontSize: scaleSize(14),
    fontFamily: 'Roboto_400Regular',
    flex: 1,
  },
  placeholder: {},
  chevron: {
    width: scaleSize(12),
    height: scaleSize(8),
    position: 'relative',
  },
  chevronLeft: {
    position: 'absolute',
    width: scaleSize(8),
    height: scaleSize(2),
    borderRadius: 1,
    transform: [{ rotate: '45deg' }],
    left: 0,
    top: scaleSize(3),
  },
  chevronRight: {
    position: 'absolute',
    width: scaleSize(8),
    height: scaleSize(2),
    borderRadius: 1,
    transform: [{ rotate: '-45deg' }],
    right: 0,
    top: scaleSize(3),
  },
  chevronLeftOpen: {
    transform: [{ rotate: '-45deg' }],
  },
  chevronRightOpen: {
    transform: [{ rotate: '45deg' }],
  },
  optionsContainer: {
    marginTop: scaleSize(10),
    borderWidth: 1,
    borderRadius: scaleSize(8),
    maxHeight: scaleSize(220),
    overflow: 'hidden',
  },
  optionsScrollView: {
    maxHeight: scaleSize(220),
  },
  optionItem: {
    paddingVertical: scaleSize(14),
    paddingHorizontal: scaleSize(16),
  },
  optionItemSelected: {
    backgroundColor: 'rgba(207, 46, 78, 0.1)',
  },
  optionText: {
    fontSize: scaleSize(14),
    fontFamily: 'Roboto_400Regular',
  },
  optionTextSelected: {
    fontFamily: 'Roboto_500Medium',
  },
});

export default FormDropdown;
