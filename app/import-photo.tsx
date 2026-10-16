import React, { useState } from "react";
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
} from "react-native";
import { useRouter } from "expo-router";
import { SafeAreaView } from "react-native-safe-area-context";
import * as ImagePicker from "expo-image-picker";
import { Image } from "expo-image";

import { Colors } from "@/constants/colors";

export default function ImportPhotoScreen() {
  const router = useRouter();

  const [imageUri, setImageUri] = useState<string | null>(null);
  const [isPicking, setIsPicking] = useState(false);

  async function selectPhoto() {
    try {
      setIsPicking(true);

      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ["images"],
        allowsEditing: false,
        quality: 1,
      });

      if (!result.canceled && result.assets.length > 0) {
        setImageUri(result.assets[0].uri);
      }
    } catch (error) {
      console.error("Failed to select image:", error);
    } finally {
      setIsPicking(false);
    }
  }

  function usePhoto() {
    if (!imageUri) return;

    router.push({
      pathname: "/normalize",
      params: {
        imageUri,
      },
    });
  }

  return (
    <SafeAreaView style={styles.container}>
      {!imageUri ? (
        /* -------------------------------------------------
           IMAGE SELECTION STATE
        ------------------------------------------------- */
        <View style={styles.selectionContainer}>
          <View style={styles.selectionHeader}>
            <View style={styles.headerText}>
                <Text style={styles.title}>Import Card</Text>

                <Text style={styles.description}>
                Select a photo of a spray card from your photo
                library to begin analysis.
                </Text>
            </View>

            <View style={styles.headerIconContainer}>
                <Text style={styles.headerIcon}>▣</Text>
            </View>
          </View>

          <TouchableOpacity
            style={styles.primaryButton}
            onPress={selectPhoto}
            disabled={isPicking}
            activeOpacity={0.8}
          >
            <Text style={styles.primaryButtonText}>
              {isPicking ? "Opening Photos..." : "Choose Photo"}
            </Text>
          </TouchableOpacity>

          <Text style={styles.hint}>
            For best results, use the highest-quality original
            image available.
          </Text>
        </View>
      ) : (
        /* -------------------------------------------------
           IMAGE PREVIEW STATE
        ------------------------------------------------- */
        <View style={styles.previewContainer}>
          <View style={styles.previewHeader}>
            <Text style={styles.title}>Review Photo</Text>

            <Text style={styles.description}>
              Make sure the spray card is visible before
              continuing.
            </Text>
          </View>

          <View style={styles.imageContainer}>
            <Image
              source={imageUri}
              style={styles.previewImage}
              contentFit="contain"
            />
          </View>

          <View style={styles.controls}>
            <TouchableOpacity
              style={styles.secondaryButton}
              onPress={() => setImageUri(null)}
              activeOpacity={0.8}
            >
              <Text style={styles.secondaryButtonText}>
                Choose Another
              </Text>
            </TouchableOpacity>

            <TouchableOpacity
              style={styles.primaryButton}
              onPress={usePhoto}
              activeOpacity={0.8}
            >
              <Text style={styles.primaryButtonText}>
                Use Photo
              </Text>
            </TouchableOpacity>
          </View>
        </View>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: Colors.background,
  },

  selectionContainer: {
    flex: 1,
    paddingHorizontal: 24,
    alignItems: "center",
  },

  previewContainer: {
    flex: 1,
    paddingHorizontal: 24,
    paddingTop: 32,
  },

  selectionHeader: {
    width: "100%",
    flexDirection: "row",
    alignItems: "flex-start",
    marginBottom: 28,
  },

  previewHeader: {
    width: "100%",
    marginBottom: 28,
  },

  headerText: {
    flex: 1,
    paddingRight: 16,
  },

  title: {
    color: Colors.text,
    fontSize: 30,
    fontWeight: "800",
  },

  description: {
    color: Colors.textSecondary,
    fontSize: 16,
    lineHeight: 23,
    marginTop: 8,
  },

  headerIconContainer: {
    width: 70,
    height: 70,
    borderRadius: 12,
    backgroundColor: Colors.accent,
    borderWidth: 2,
    borderColor: Colors.border,
    justifyContent: "center",
    alignItems: "center",
    marginTop: 2,
  },

  headerIcon: {
    color: Colors.accentLight,
    fontSize: 22,
  },

  primaryButton: {
    maxHeight: 58,
    minHeight: 58,
    borderRadius: 14,
    backgroundColor: Colors.primaryLight,
    justifyContent: "center",
    alignItems: "center",
    paddingHorizontal: 24,
    flex: 1,
  },

  primaryButtonText: {
    color: Colors.background,
    fontSize: 17,
    fontWeight: "700",
    textAlign: "center",
  },

  secondaryButton: {
    minHeight: 58,
    borderRadius: 14,
    backgroundColor: Colors.surface,
    borderWidth: 2,
    borderColor: Colors.border,
    justifyContent: "center",
    alignItems: "center",
    paddingHorizontal: 18,
    flex: 1,
  },

  secondaryButtonText: {
    color: Colors.text,
    fontSize: 16,
    fontWeight: "700",
    textAlign: "center",
  },

  hint: {
    color: Colors.textSecondary,
    fontSize: 13,
    textAlign: "center",
    lineHeight: 19,
    marginTop: 18,
    maxWidth: 320,
    position: "absolute",
    bottom: 32,
  },

  imageContainer: {
    flex: 1,
    backgroundColor: Colors.surface,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: Colors.border,
    overflow: "hidden",
    marginBottom: 18,
  },

  previewImage: {
    width: "100%",
    height: "100%",
  },

  controls: {
    flexDirection: "row",
    gap: 12,
    marginBottom: 8,
  },
});