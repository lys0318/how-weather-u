import React, { useEffect, useState } from 'react';
import { View, ActivityIndicator, AppState } from 'react-native';
import { NavigationContainer, useNavigation } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { StatusBar } from 'expo-status-bar';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import * as Notifications from 'expo-notifications';
import { Ionicons } from '@expo/vector-icons';
import { useFonts } from 'expo-font';
import { COLORS } from './src/constants/theme';

// 위젯 백그라운드 갱신 태스크 (위젯 있으면 등록, 없으면 해제)
import { syncWidgetRefreshTask } from './src/tasks/backgroundTask';
syncWidgetRefreshTask();

// Sentry 에러 모니터링 (DSN 없으면 skip)
import { initSentry } from './src/lib/sentry';
initSentry();

// AdMob 초기화 (네이티브 모듈 없는 빌드에선 graceful skip)
import { initAds } from './src/services/ads';
initAds();

// 인앱 업데이트 체크 (새 버전 있으면 강제 업데이트)
import { checkForUpdate } from './src/services/inAppUpdate';
checkForUpdate();

// 포그라운드 알림 표시 설정
Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowAlert: true,
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: false,
    shouldSetBadge: false,
  }),
});

import HomeScreen from './src/screens/HomeScreen';
import MapScreen from './src/screens/MapScreen';
import MessagingScreen from './src/screens/MessagingScreen';
import HistoryScreen from './src/screens/HistoryScreen';
import SettingsScreen from './src/screens/SettingsScreen';
import LoginScreen from './src/screens/LoginScreen';
import PermissionSetupScreen from './src/screens/PermissionSetupScreen';
import { getHasOnboarded } from './src/utils/storage';
import { AuthProvider, useAuth } from './src/contexts/AuthContext';
import { PremiumProvider } from './src/contexts/PremiumContext';
import { LanguageProvider, useI18n } from './src/i18n';
import { logAppEvent } from './src/services/appEvent';
import type { MapPlace } from './src/services/tourMap';

export type RootStackParamList = {
  Login: undefined;
  PermissionSetup: undefined;
  Main: undefined;
};

export type MainTabParamList = {
  Home: undefined;
  Map: { focus?: MapPlace } | undefined;
  Messaging: undefined;
  History: undefined;
  Settings: undefined;
};

const Stack = createNativeStackNavigator<RootStackParamList>();
const Tab = createBottomTabNavigator<MainTabParamList>();

// 알림을 눌러 앱이 열렸을 때 같은 알림을 두 번 처리하지 않도록 (화면이 다시 올라와도)
let handledNotif: string | null = null;

function MainTabs() {
  const { t } = useI18n();
  const navigation = useNavigation<any>();

  // 아침 알림의 '가기 좋은 곳'을 누르면 지도 탭에서 그 장소를 연다
  const response = Notifications.useLastNotificationResponse();
  useEffect(() => {
    if (!response) return;
    const id = `${response.notification.request.identifier}:${response.notification.date}`;
    const data = response.notification.request.content.data as { screen?: string; focus?: MapPlace } | undefined;
    if (handledNotif === id) return;
    handledNotif = id;
    logAppEvent('notif');
    if (data?.screen !== 'Map' || !data.focus) return;
    navigation.navigate('Main', { screen: 'Map', params: { focus: data.focus } });
  }, [response, navigation]);

  return (
    <Tab.Navigator
      screenOptions={{
        headerShown: false,
        tabBarStyle: { backgroundColor: COLORS.card, borderTopColor: COLORS.line, borderTopWidth: 1 },
        tabBarActiveTintColor: COLORS.ember,
        tabBarInactiveTintColor: COLORS.ink3,
      }}
    >
      <Tab.Screen
        name="Home"
        component={HomeScreen}
        options={{
          title: t('tabs.home'),
          tabBarIcon: ({ color, size }) => (
            <Ionicons name="home" size={size} color={color} />
          ),
        }}
      />
      <Tab.Screen
        name="Map"
        component={MapScreen}
        options={{
          title: t('tabs.map'),
          tabBarIcon: ({ color, size }) => (
            <Ionicons name="map" size={size} color={color} />
          ),
        }}
      />
      <Tab.Screen
        name="Messaging"
        component={MessagingScreen}
        options={{
          title: t('tabs.messaging'),
          tabBarIcon: ({ color, size }) => (
            <Ionicons name="chatbubble-ellipses" size={size} color={color} />
          ),
        }}
      />
      <Tab.Screen
        name="History"
        component={HistoryScreen}
        options={{
          title: t('tabs.history'),
          tabBarIcon: ({ color, size }) => (
            <Ionicons name="time" size={size} color={color} />
          ),
        }}
      />
      <Tab.Screen
        name="Settings"
        component={SettingsScreen}
        options={{
          title: t('tabs.settings'),
          tabBarIcon: ({ color, size }) => (
            <Ionicons name="settings" size={size} color={color} />
          ),
        }}
      />
    </Tab.Navigator>
  );
}

function LoadingScreen() {
  return (
    <View style={{ flex: 1, backgroundColor: COLORS.paper, justifyContent: 'center', alignItems: 'center' }}>
      <ActivityIndicator color={COLORS.ember} />
    </View>
  );
}

function AppNavigator() {
  const [hasOnboarded, setHasOnboarded] = useState<boolean | null>(null);
  const { session, loading: authLoading } = useAuth();

  useEffect(() => {
    getHasOnboarded().then((value) => setHasOnboarded(value));
  }, []);

  // 실사용자 측정 — 하루 한 번 '앱 열림'을 남긴다 (로그인·게스트 세션이 생긴 뒤)
  useEffect(() => {
    if (session) logAppEvent('open');
  }, [session]);

  if (hasOnboarded === null || authLoading) {
    return <LoadingScreen />;
  }

  // 라우팅 결정:
  // 1) 로그인 안 됨 → Login
  // 2) 로그인됐는데 권한 설정 안 함 → PermissionSetup
  // 3) 둘 다 OK → Main
  return (
    <NavigationContainer>
      <StatusBar style="light" />
      <Stack.Navigator screenOptions={{ headerShown: false }}>
        {!session ? (
          <Stack.Screen name="Login" component={LoginScreen} />
        ) : !hasOnboarded ? (
          <Stack.Screen name="PermissionSetup">
            {() => <PermissionSetupScreen onDone={() => setHasOnboarded(true)} />}
          </Stack.Screen>
        ) : (
          <Stack.Screen name="Main" component={MainTabs} />
        )}
      </Stack.Navigator>
    </NavigationContainer>
  );
}

export default function App() {
  // 앱이 앞으로 돌아올 때 업데이트를 다시 확인한다.
  // 플레이 스토어가 새 버전 정보를 캐시해 두는 구조라, 실행 시점 한 번만 보면 놓칠 수 있다.
  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        checkForUpdate();
        logAppEvent('open'); // 날짜가 바뀐 뒤 돌아온 경우도 센다
      }
    });
    return () => sub.remove();
  }, []);

  const [fontsLoaded, fontError] = useFonts({
    GowunBatang: require('./assets/fonts/GowunBatang-Regular.ttf'),
    GowunBatangBold: require('./assets/fonts/GowunBatang-Bold.ttf'),
    Newsreader: require('./assets/fonts/Newsreader-Regular.ttf'),
    NewsreaderLight: require('./assets/fonts/Newsreader-Light.ttf'),
    SplineSansMono: require('./assets/fonts/SplineSansMono-Regular.ttf'),
    SplineSansMonoMedium: require('./assets/fonts/SplineSansMono-Medium.ttf'),
  });

  // 폰트 로딩 전에는 로딩 화면 (에러 시엔 시스템 폰트로 폴백하며 진행)
  if (!fontsLoaded && !fontError) {
    return <LoadingScreen />;
  }

  return (
    <SafeAreaProvider>
      <LanguageProvider>
        <AuthProvider>
          <PremiumProvider>
            <AppNavigator />
          </PremiumProvider>
        </AuthProvider>
      </LanguageProvider>
    </SafeAreaProvider>
  );
}
