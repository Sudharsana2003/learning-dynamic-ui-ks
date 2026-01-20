import React from 'react';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import HomeScreen from '../screens/HomeScreen';
import ProfileScreen from '../screens/ProfileScreen';
import ExploreScreen from '../screens/ExploreScreen';
import HomeFilled from '../assets/Navbar/HomeFilled.svg';
import HomeOutlined from '../assets/Navbar/HomeOutlined.svg';
import ExploreFilled from '../assets/Navbar/ExploreFilled.svg';
import ExploreOutlined from '../assets/Navbar/ExploreOutlined.svg';
import MyListFilled from '../assets/Navbar/MyListFilled.svg';
import MyListOutlined from '../assets/Navbar/MyListOutlined.svg';
import ProfileFilled from '../assets/Navbar/ProfileFilled.svg';
import ProfileOutlined from '../assets/Navbar/ProfileOutlined.svg';
import { StyleSheet, View } from 'react-native';
import GlobalText from '../components/common/GlobalText';
import MyListScreen from '@screens/MyListScreen';
import { useTranslation } from 'react-i18next';
import { typography } from 'theme/typography';
import { scaleSize, getResponsiveSpacing } from '../utils/responsiveUtils';
import { useTheme } from '@/contexts/ThemeContext';

const Tab = createBottomTabNavigator();

const iconSize = scaleSize(22); // Reduced to leave more space for text labels

const makeLabel =
  (text: string) =>
  ({ color }: { focused: boolean; color: string }) => (
    <GlobalText
      style={[typography.bodyText, styles.tabLabel, { color }]}
      adjustsFontSizeToFit
      numberOfLines={1}
      minimumFontScale={0.7}
    >
      {text}
    </GlobalText>
  );

export default function BottomTabNavigator() {
  const { t } = useTranslation();
  const { colors } = useTheme();

  return (
    <Tab.Navigator
      screenOptions={({ route }) => ({
        headerShown: false,
        tabBarActiveTintColor: colors.brand.tabActive,
        tabBarInactiveTintColor: colors.brand.tabInactive,
        tabBarLabelStyle: styles.tabLabel,
        tabBarStyle: {
          height: scaleSize(70), // Increased height to accommodate responsive text
          paddingBottom: getResponsiveSpacing(8), // Increased bottom padding
          paddingTop: getResponsiveSpacing(4), // Reduced top padding to give more space for text
          backgroundColor: colors.background.primary,
          borderBlockStartColor: colors.background.primary,
        },
        tabBarIcon: ({ focused }) => {
          let Icon;
          if (route.name === 'Home') {
            Icon = focused ? HomeFilled : HomeOutlined;
          } else if (route.name === 'Explore') {
            Icon = focused ? ExploreFilled : ExploreOutlined;
          } else if (route.name === 'My List') {
            Icon = focused ? MyListFilled : MyListOutlined;
          } else if (route.name === 'Profile') {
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
          tabBarLabel: makeLabel(t('bottom_tabs.home')),
        }}
      />
      {/* <Tab.Screen
        name="Explore"
        component={ExploreScreen}
        options={{
          tabBarLabel: makeLabel(t('bottom_tabs.explore')),
        }}
      /> */}
      <Tab.Screen
        name="My List"
        component={MyListScreen}
        options={{
          tabBarLabel: makeLabel(t('bottom_tabs.my_list')),
        }}
      />
      <Tab.Screen
        name="Profile"
        component={ProfileScreen}
        options={{
          tabBarLabel: makeLabel(t('bottom_tabs.profile')),
        }}
      />
    </Tab.Navigator>
  );
}

const styles = StyleSheet.create({
  // override only spacing/size, leave font to typography
  tabLabel: {
    marginBottom: scaleSize(4), // Increased margin for better text positioning
    marginTop: scaleSize(2),
  },
});
