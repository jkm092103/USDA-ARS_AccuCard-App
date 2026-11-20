import { Colors } from "@/constants/colors";
import { Image } from "expo-image";
import { useRouter } from "expo-router";
import { useState } from "react";
import {
  Pressable,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";

export default function HomeScreen() {
  const router = useRouter();
  const [importExpanded, setImportExpanded] = useState(false);

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.content}>

        {/* Header */}
        <View style={styles.header}>
          <Image style={styles.logo} source={require("../assets/images/AccuCardLogo.png")} />
          <Text style={styles.subtitle}>
            Spray Card Analysis
          </Text>
        </View>

        {/* New Test */}
        <TouchableOpacity
          style={styles.primaryButton}
          onPress={() => router.push("/new-test")}
          activeOpacity={0.8}
        >
          <Text style={styles.primaryButtonText}>
            + New Test
          </Text>
        </TouchableOpacity>

        {/* Import */}
        <TouchableOpacity
          style={styles.importButton}
          onPress={() => setImportExpanded((current) => !current)}
          activeOpacity={0.8}
        >
          <Text style={styles.importButtonText}>
            Import...
          </Text>

          <Text style={styles.chevron}>
            {importExpanded ? "▲" : "▼"}
          </Text>
        </TouchableOpacity>

        {/* Import Options */}
        {importExpanded && (
          <View style={styles.importOptions}>

            <TouchableOpacity
              style={styles.importOption}
              onPress={() => router.push("/import-photo")}
              activeOpacity={0.8}
            >
              <View style={styles.optionIcon}>
                <Text style={styles.optionIconText}>▣</Text>
              </View>

              <View style={styles.optionTextContainer}>
                <Text style={styles.optionTitle}>
                  Import Single Card
                </Text>

                <Text style={styles.optionDescription}>
                  Process one spray-card image
                </Text>
              </View>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.importOption}
              onPress={() => {
                console.log("Import Study selected");
              }}
              activeOpacity={0.8}
            >
              <View style={styles.optionIcon}>
                <Text style={styles.optionIconText}>▤</Text>
              </View>

              <View style={styles.optionTextContainer}>
                <Text style={styles.optionTitle}>
                  Import Study
                </Text>

                <Text style={styles.optionDescription}>
                  Import a collection of cards for analysis
                </Text>
              </View>
            </TouchableOpacity>

            <Pressable
              style={styles.primaryButton}
              onPress={() => router.push("/web-camera-test")}
            >
              <Text style={styles.primaryButtonText}>
                Test WebView Camera
              </Text>
            </Pressable>

          </View>
        )}

        {/* Previous Tests */}
        <View style={styles.previousSection}>
          <Text style={styles.sectionTitle}>
            Previous Tests
          </Text>

          <View style={styles.emptyState}>
            <Text style={styles.emptyStateText}>
              No tests yet
            </Text>

            <Text style={styles.emptyStateSubtext}>
              Create a new test or import a card to get started.
            </Text>
          </View>
        </View>

      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: Colors.background,
  },

  content: {
    flex: 1,
    paddingHorizontal: 24,
    paddingTop: 32,
  },

  header: {
    marginBottom: 36,
  },

  title: {
    fontSize: 42,
    fontWeight: "800",
    color: Colors.text,
    letterSpacing: -1,
  },

  logo: {
    width: 350,
    height: 100,
    resizeMode: "contain",
    alignSelf: "center",
  },

  subtitle: {
    fontSize: 17,
    color: Colors.textSecondary,
    marginTop: 4,
  },

  primaryButton: {
    height: 64,
    borderRadius: 14,
    backgroundColor: Colors.primaryLight,
    justifyContent: "center",
    alignItems: "center",
    marginBottom: 12,
  },

  primaryButtonText: {
    color: Colors.background,
    fontSize: 19,
    fontWeight: "700",
  },

  importButton: {
    height: 60,
    borderRadius: 14,
    borderWidth: 2,
    borderColor: Colors.accent,
    backgroundColor: Colors.surface,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    marginBottom: 8,
  },

  importButtonText: {
    color: Colors.text,
    fontSize: 18,
    fontWeight: "700",
  },

  chevron: {
    color: Colors.accentLight,
    fontSize: 12,
    marginLeft: 10,
  },

  importOptions: {
    backgroundColor: Colors.surface,
    borderRadius: 14,
    overflow: "hidden",
    borderWidth: 1,
    borderColor: Colors.border,
    marginBottom: 28,
  },

  importOption: {
    minHeight: 82,
    paddingHorizontal: 16,
    paddingVertical: 12,
    flexDirection: "row",
    alignItems: "center",
  },

  optionIcon: {
    width: 44,
    height: 44,
    borderRadius: 10,
    backgroundColor: Colors.accent,
    justifyContent: "center",
    alignItems: "center",
    marginRight: 14,
  },

  optionIconText: {
    color: Colors.accentLight,
    fontSize: 22,
  },

  optionTextContainer: {
    flex: 1,
  },

  optionTitle: {
    color: Colors.text,
    fontSize: 16,
    fontWeight: "700",
  },

  optionDescription: {
    color: Colors.textSecondary,
    fontSize: 13,
    marginTop: 3,
  },

  previousSection: {
    marginTop: 4,
  },

  sectionTitle: {
    color: Colors.text,
    fontSize: 21,
    fontWeight: "700",
    marginBottom: 12,
  },

  emptyState: {
    backgroundColor: Colors.surface,
    borderRadius: 14,
    padding: 24,
    borderWidth: 1,
    borderColor: Colors.border,
  },

  emptyStateText: {
    color: Colors.text,
    fontSize: 16,
    fontWeight: "600",
    textAlign: "center",
  },

  emptyStateSubtext: {
    color: Colors.textSecondary,
    fontSize: 14,
    textAlign: "center",
    marginTop: 6,
    lineHeight: 20,
  },
});