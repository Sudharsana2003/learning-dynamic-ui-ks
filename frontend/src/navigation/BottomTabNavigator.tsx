import React from "react";
import { createBottomTabNavigator } from "@react-navigation/bottom-tabs";
import HomeScreen from "../screens/HomeScreen";
import ProfileScreen from "../screens/ProfileScreen";
import HomeFilled from "../assets/Navbar/HomeFilled.svg";
import HomeOutlined from "../assets/Navbar/HomeOutlined.svg";
import MyListFilled from "../assets/Navbar/MyListFilled.svg";
import MyListOutlined from "../assets/Navbar/MyListOutlined.svg";
import ProfileFilled from "../assets/Navbar/ProfileFilled.svg";
import ProfileOutlined from "../assets/Navbar/ProfileOutlined.svg";
import { StyleSheet, View } from "react-native";
import MyListScreen from "@screens/MyListScreen";
import { useTranslation } from "react-i18next";
import { typography } from "theme/typography";

const Tab = createBottomTabNavigator();

const iconSize = 25;

export default function BottomTabNavigator() {
  const { t } = useTranslation();
  return (
    <Tab.Navigator
      screenOptions={({ route }) => ({
        headerShown: false,
        tabBarActiveTintColor: "#CF2E4E",
        tabBarInactiveTintColor: "#5C5C5C",
        tabBarLabelStyle: [typography.bodyText, styles.tabLabel],
        tabBarStyle: {
          height: 60,
          paddingBottom: 6,
          paddingTop: 6,
          backgroundColor: "black",
          borderBlockStartColor: "black",
        },
        tabBarIcon: ({ focused }) => {
          let Icon;
          if (route.name === "Home") {
            Icon = focused ? HomeFilled : HomeOutlined;
          } else if (route.name === "My List") {
            Icon = focused ? MyListFilled : MyListOutlined;
          } else if (route.name === "Profile") {
            Icon = focused ? ProfileFilled : ProfileOutlined;
          }

          return (
            <View style={{ width: iconSize, height: iconSize }}>
              {Icon ? <Icon width={iconSize} height={iconSize} /> : null}
            </View>
          );
        },
      })}
    >
      <Tab.Screen
        name="Home"
        component={HomeScreen}
        options={{
          tabBarLabel: t("bottom_tabs.home"),
        }}
      />
      <Tab.Screen
        name="My List"
        component={MyListScreen}
        options={{
          tabBarLabel: t("bottom_tabs.my_list"),
        }}
      />
      <Tab.Screen
        name="Profile"
        component={ProfileScreen}
        options={{
          tabBarLabel: t("bottom_tabs.profile"),
        }}
      />
    </Tab.Navigator>
  );
}

const styles = StyleSheet.create({
  // override only spacing/size, leave font to typography
  tabLabel: {
    color: "#5C5C5C",
    marginBottom: 2,
  },
});
