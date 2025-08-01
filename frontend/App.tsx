import VideoFeedScreen from "./src/screens/VideoFeedScreen";
import { NavigationContainer } from "@react-navigation/native";
import { createNativeStackNavigator } from "@react-navigation/native-stack";
import {
  useFonts,
  Roboto_600SemiBold,
  Roboto_400Regular,
  Roboto_700Bold

} from "@expo-google-fonts/roboto";
import { View, ActivityIndicator, Text } from "react-native";

const Stack = createNativeStackNavigator();

export default function App() {
  const [fontsLoaded] = useFonts({
    Roboto_600SemiBold,
    Roboto_400Regular,
    Roboto_700Bold
  });

  // Show a loading spinner until fonts are ready
  if (!fontsLoaded) {
    return (
      <View
        style={{
          flex: 1,
          backgroundColor: "#000",
          justifyContent: "center",
          alignItems: "center",
        }}
      >
        <ActivityIndicator size="large" color="#fff" />
      </View>
    );
  }

  //  Set Roboto Regular as the default font for all <Text>
  (Text as any).defaultProps = {
    ...(Text as any).defaultProps,
    style: { fontFamily: "Roboto_400Regular" },
  };

  return (
    <NavigationContainer>
      <Stack.Navigator screenOptions={{ headerShown: false }}>
        <Stack.Screen name="Video" component={VideoFeedScreen} />
      </Stack.Navigator>
    </NavigationContainer>
  );
}
