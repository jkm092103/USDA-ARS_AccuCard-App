import { Colors } from "@/constants/colors";
import type { CardCalibration } from "@/types/card";
import { router } from "expo-router";
import { useState } from "react";
import {
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from "react-native";

export default function NewTestScreen() {
  const [testName, setTestName] = useState("");
  const [notes, setNotes] = useState("");
  const [cardWidth, setCardWidth] = useState("");
  const [cardHeight, setCardHeight] = useState("");
  const [cardUnits, setCardUnits] =
    useState<CardCalibration["units"]>("mm");

  function initializeTest(mode: "manual" | "live" = "manual") {
    const width = Number(cardWidth);
    const height = Number(cardHeight);

    if (!cardWidth.trim() || !Number.isFinite(width) || width <= 0) {
      Alert.alert(
        "Invalid Card Width",
        "Please enter a valid card width."
      );
      return;
    }

    if (!cardHeight.trim() || !Number.isFinite(height) || height <= 0) {
      Alert.alert(
        "Invalid Card Height",
        "Please enter a valid card height."
      );
      return;
    }

    console.log("Initializing test:", {
      testName,
      notes,
      cardWidth: width,
      cardHeight: height,
      cardUnits,
    });

    const routeParams = {
      cardWidth: width.toString(),
      cardHeight: height.toString(),
      cardUnits,
    };

    if (mode === "live") {
      router.push({
        pathname: "/web-camera-test",
        params: routeParams,
      });
    } else {
      router.push({
        pathname: "/capture",
        params: routeParams,
      });
    }
  }

  return (
    <ScrollView contentContainerStyle={styles.container}>
      <Text style={styles.heading}>Initialize Test</Text>

      <Text style={styles.description}>
        Enter the basic information for this spray-card test.
      </Text>

      <View style={styles.section}>
        <Text style={styles.label}>Test Name</Text>

        <TextInput
          style={styles.input}
          placeholder="e.g. Pass 1"
          value={testName}
          onChangeText={setTestName}
        />
      </View>

      <View style={styles.section}>
        <Text style={styles.label}>Notes</Text>

        <TextInput
          style={[styles.input, styles.notesInput]}
          placeholder="Optional notes about this test..."
          value={notes}
          onChangeText={setNotes}
          multiline
        />
      </View>

      <View style={styles.section}>
        <Text style={styles.sectionTitle}>
          Card Dimensions
        </Text>

        <Text style={styles.sectionDescription}>
          Enter the physical dimensions of the spray cards used in
          this test.
        </Text>

        <View style={styles.dimensionRow}>
          <View style={styles.dimensionInputContainer}>
            <Text style={styles.inputLabel}>Width</Text>

            <TextInput
              style={styles.dimensionInput}
              value={cardWidth}
              onChangeText={setCardWidth}
              placeholder="Width"
              placeholderTextColor={Colors.muted}
              keyboardType="decimal-pad"
            />
          </View>

          <View style={styles.dimensionInputContainer}>
            <Text style={styles.inputLabel}>Height</Text>

            <TextInput
              style={styles.dimensionInput}
              value={cardHeight}
              onChangeText={setCardHeight}
              placeholder="Height"
              placeholderTextColor={Colors.muted}
              keyboardType="decimal-pad"
            />
          </View>

          <View style={styles.unitContainer}>
            <Text style={styles.inputLabel}>Units</Text>

            <View style={styles.unitDisplay}>
              <Text style={styles.unitText}>mm</Text>
            </View>
          </View>
        </View>
      </View>

      <Pressable
        style={[
          styles.button,
          !testName.trim() && styles.buttonDisabled,
        ]}
        onPress={() => initializeTest("live")}
        disabled={!testName.trim()}
      >
        <Text style={styles.buttonText}>
          Continue to Live Card Scan
        </Text>
      </Pressable>

      <Pressable
        style={[
          styles.button,
          styles.liveScanButton,
          !testName.trim() && styles.buttonDisabled,
        ]}
        onPress={() => initializeTest("live")}
        disabled={!testName.trim()}
      >
        <Text style={styles.buttonText}>
          Live Card Scan
        </Text>
      </Pressable>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: {
    padding: 24,
    paddingBottom: 40,
    flex: 1,
    backgroundColor: Colors.background,
  },

  heading: {
    fontSize: 32,
    fontWeight: "700",
    marginBottom: 8,
    color: Colors.text,
  },

  description: {
    fontSize: 17,
    marginBottom: 0,
    lineHeight: 24,
    color: Colors.textSecondary,
  },

  section: {
    marginHorizontal: 16,
    marginTop: 20,
    padding: 16,
    borderRadius: 14,
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.border,
  },

  sectionTitle: {
    color: Colors.text,
    fontSize: 18,
    fontWeight: "700",
    marginBottom: 6,
  },

  sectionDescription: {
    color: Colors.textSecondary,
    fontSize: 14,
    lineHeight: 20,
    marginBottom: 16,
  },

  dimensionRow: {
    flexDirection: "row",
    alignItems: "flex-end",
    gap: 10,
  },

  dimensionInputContainer: {
    flex: 1,
  },

  inputLabel: {
    color: Colors.textSecondary,
    fontSize: 13,
    fontWeight: "600",
    marginBottom: 6,
  },

  dimensionInput: {
    height: 48,
    paddingHorizontal: 12,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: Colors.border,
    backgroundColor: Colors.background,
    color: Colors.text,
    fontSize: 16,
  },

  unitContainer: {
    width: 64,
  },

  unitDisplay: {
    height: 48,
    paddingHorizontal: 12,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: Colors.border,
    backgroundColor: Colors.background,
    justifyContent: "center",
    alignItems: "center",
  },

  unitText: {
    color: Colors.text,
    fontSize: 16,
    fontWeight: "600",
  },

  label: {
    fontSize: 17,
    fontWeight: "600",
    marginBottom: 8,
    color: Colors.text,
  },

  input: {
    borderWidth: 1,
    borderRadius: 10,
    padding: 14,
    fontSize: 17,
    backgroundColor: Colors.surface,
    color: Colors.text,
    borderColor: Colors.border,
  },

  notesInput: {
    minHeight: 120,
    textAlignVertical: "top",
  },

  button: {
    marginTop: 16,
    padding: 18,
    borderRadius: 12,
    alignItems: "center",
    backgroundColor: Colors.primaryLight,
  },

  buttonDisabled: {
    opacity: 0.4,
  },

  buttonText: {
    color: Colors.background,
    fontSize: 18,
    fontWeight: "600",
  },

  liveScanButton: {
    backgroundColor: Colors.accent,
  },
});