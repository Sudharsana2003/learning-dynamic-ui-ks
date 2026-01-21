/**
 * Popup Utilities
 *
 * Utility functions to show common popups using the StyledPopup component
 */

import React from 'react';

interface PopupAction {
  text: string;
  onPress: () => void;
  style?: 'primary' | 'secondary';
  disabled?: boolean;
}

export interface ShowPopupOptions {
  title?: string;
  message?: string;
  primaryAction?: PopupAction;
  secondaryAction?: PopupAction;
  type?: 'normal' | 'error' | 'success' | 'warning';
  onBackdropPress?: () => void;
  showCloseButton?: boolean;
}

/**
 * Show a generic popup with customizable options
 */
export const showPopup = (options: ShowPopupOptions) => {
  // This would typically be implemented using a popup context or state management
  // For now, returning the options that can be used by components
  return options;
};

/**
 * Show an error popup with retry option
 */
export const showErrorPopup = (
  title: string = 'Error',
  message: string,
  retryCallback?: () => void,
  dismissCallback?: () => void
): ShowPopupOptions => {
  const actions: {
    primaryAction?: PopupAction;
    secondaryAction?: PopupAction;
  } = {};

  if (retryCallback) {
    actions.primaryAction = {
      text: 'Retry',
      onPress: retryCallback,
    };
    actions.secondaryAction = {
      text: 'Cancel',
      onPress: dismissCallback || (() => {}),
    };
  } else {
    actions.primaryAction = {
      text: 'OK',
      onPress: dismissCallback || (() => {}), // Simple function that does nothing
    };
  }

  return {
    title,
    message,
    type: 'error',
    ...actions,
  };
};

/**
 * Show a success popup
 */
export const showSuccessPopup = (
  title: string = 'Success',
  message: string,
  onOk?: () => void
): ShowPopupOptions => {
  return {
    title,
    message,
    type: 'success',
    primaryAction: {
      text: 'OK',
      onPress: onOk || (() => {}),
    },
  };
};

/**
 * Show a confirmation popup
 */
export const showConfirmationPopup = (
  title: string,
  message: string,
  onConfirm: () => void,
  onCancel?: () => void,
  confirmText: string = 'Confirm',
  cancelText: string = 'Cancel'
): ShowPopupOptions => {
  return {
    title,
    message,
    type: 'normal',
    primaryAction: {
      text: confirmText,
      onPress: onConfirm,
    },
    secondaryAction: {
      text: cancelText,
      onPress: onCancel || (() => {}),
    },
  };
};

/**
 * Show a warning popup
 */
export const showWarningPopup = (
  title: string = 'Warning',
  message: string,
  onOk?: () => void
): ShowPopupOptions => {
  return {
    title,
    message,
    type: 'warning',
    primaryAction: {
      text: 'OK',
      onPress: onOk || (() => {}),
    },
  };
};

export default {
  showPopup,
  showErrorPopup,
  showSuccessPopup,
  showConfirmationPopup,
  showWarningPopup,
};
