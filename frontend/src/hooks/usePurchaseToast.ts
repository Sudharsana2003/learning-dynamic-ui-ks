import { useState, useRef } from "react";
import { Animated } from "react-native";

export const usePurchaseToast = () => {
  const [toastMessage, setToastMessage] = useState("");
  const [toastSubMessage, setToastSubMessage] = useState("");
  const toastOpacity = useRef(new Animated.Value(0)).current;

  const showToast = (message: string, subMessage: string) => {
    setToastMessage(message);
    setToastSubMessage(subMessage);

    Animated.timing(toastOpacity, {
      toValue: 1,
      duration: 200,
      useNativeDriver: true,
    }).start();

    setTimeout(() => {
      Animated.timing(toastOpacity, {
        toValue: 0,
        duration: 300,
        useNativeDriver: true,
      }).start(() => {
        setToastMessage("");
        setToastSubMessage("");
      });
    }, 3000);
  };

  return {
    toastOpacity,
    toastMessage,
    toastSubMessage,
    showToast,
  };
};
