/**
 * Popup Context
 *
 * Global context for managing popup state and displaying popups from anywhere in the app
 */

import React, { createContext, useContext, useState, useCallback } from "react";
import StyledPopup from "../components/StyledPopup";
import { ShowPopupOptions } from "../utils/popupUtils";

interface PopupContextType {
  showPopup: (options: ShowPopupOptions) => void;
  showPopupWithAutoClose: (options: ShowPopupOptions) => void; // New helper
  hidePopup: () => void;
  isVisible: boolean;
}

const PopupContext = createContext<PopupContextType | undefined>(undefined);

interface PopupProviderProps {
  children: React.ReactNode;
}

export const PopupProvider: React.FC<PopupProviderProps> = ({ children }) => {
  const [popupState, setPopupState] = useState<{
    isVisible: boolean;
    options: ShowPopupOptions | null;
  }>({
    isVisible: false,
    options: null,
  });

  const showPopup = useCallback((options: ShowPopupOptions) => {
    setPopupState({
      isVisible: true,
      options,
    });
  }, []);

  const hidePopup = useCallback(() => {
    setPopupState({
      isVisible: false,
      options: null,
    });
  }, []);

  const showPopupWithAutoClose = useCallback(
    (options: ShowPopupOptions) => {
      const wrappedOptions = { ...options };

      if (wrappedOptions.primaryAction) {
        const originalOnPress = wrappedOptions.primaryAction.onPress;
        wrappedOptions.primaryAction.onPress = () => {
          originalOnPress();
          hidePopup();
        };
      }

      if (wrappedOptions.secondaryAction) {
        const originalOnPress = wrappedOptions.secondaryAction.onPress;
        wrappedOptions.secondaryAction.onPress = () => {
          originalOnPress();
          hidePopup();
        };
      }

      showPopup(wrappedOptions);
    },
    [showPopup, hidePopup]
  );

  const handleBackdropPress = useCallback(() => {
    if (popupState.options?.onBackdropPress) {
      popupState.options.onBackdropPress();
    } else {
      hidePopup();
    }
  }, [popupState.options, hidePopup]);

  const contextValue: PopupContextType = {
    showPopup,
    showPopupWithAutoClose,
    hidePopup,
    isVisible: popupState.isVisible,
  };

  return (
    <PopupContext.Provider value={contextValue}>
      {children}
      <StyledPopup
        isVisible={popupState.isVisible}
        title={popupState.options?.title}
        message={popupState.options?.message}
        primaryAction={popupState.options?.primaryAction}
        secondaryAction={popupState.options?.secondaryAction}
        type={popupState.options?.type}
        onBackdropPress={handleBackdropPress}
        showCloseButton={popupState.options?.showCloseButton}
      />
    </PopupContext.Provider>
  );
};

export const usePopup = (): PopupContextType => {
  const context = useContext(PopupContext);
  if (context === undefined) {
    throw new Error("usePopup must be used within a PopupProvider");
  }
  return context;
};

export default PopupContext;
