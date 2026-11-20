import { Colors } from "@/constants/colors";
import { Stack } from "expo-router";
import { GestureHandlerRootView } from "react-native-gesture-handler";

export default function RootLayout() {
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <Stack
        screenOptions={{
          headerStyle: {
            backgroundColor: Colors.background,
          },
          headerTintColor: Colors.text,
          headerTitleStyle: {
            fontWeight: "600",
          },
          headerShadowVisible: false,
        }}
      >
        <Stack.Screen
          name="index"
          options={{
            title: "AccuCard",
            headerShown: false,
          }}
        />

        <Stack.Screen
          name="new-test"
          options={{
            title: "New Test",
            headerBackTitle: "Home",
          }}
        />

        <Stack.Screen
          name="capture"
          options={{
            title: "Card Capture",
            headerBackTitle: "Back",
          }}
        />

        <Stack.Screen
          name="import-photo"
          options={{
            title: "Import Card",
            headerBackTitle: "Back",
          }}
        />

        <Stack.Screen
          name="normalize"
          options={{
            title: "Normalize Card",
            headerBackTitle: "Back",
          }}
        />

        <Stack.Screen
          name="review"
          options={{
            title: "Review Card",
            headerBackTitle: "Back",
          }}
        />

        <Stack.Screen
          name="web-camera-test"
          options={{
            title: "Live Card Scan",
            headerBackTitle: "Back",
          }}
        />
      </Stack>
    </GestureHandlerRootView>
  );
}