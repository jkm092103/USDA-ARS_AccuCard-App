import React, {
  useEffect,
  useMemo,
  useRef,
} from "react";
import {
  StyleSheet,
  View,
  PanResponder,
} from "react-native";

import Animated, {
  type SharedValue,
  useAnimatedStyle,
} from "react-native-reanimated";

import { Colors } from "@/constants/colors";

interface CornerHandleProps {
  x: number;
  y: number;

  /*
   * Unzoomed image dimensions.
   */
  imageWidth: number;
  imageHeight: number;

  /*
   * Position of image inside imageArea.
   */
  imageOffsetX: number;
  imageOffsetY: number;

  /*
   * Current image transformation.
   */
  scale: SharedValue<number>;
  translateX: SharedValue<number>;
  translateY: SharedValue<number>;

  onMove: (
    x: number,
    y: number
  ) => void;

  size?: number;
}

export default function CornerHandle({
  x,
  y,

  imageWidth,
  imageHeight,

  imageOffsetX,
  imageOffsetY,

  scale,
  translateX,
  translateY,

  onMove,

  size = 26,
}: CornerHandleProps) {
  /*
   * Keep latest values available to
   * PanResponder without recreating it.
   */
  const propsRef = useRef({
    x,
    y,
    imageWidth,
    imageHeight,
    imageOffsetX,
    imageOffsetY,
    scale,
    translateX,
    translateY,
    onMove,
  });

  useEffect(() => {
    propsRef.current = {
      x,
      y,
      imageWidth,
      imageHeight,
      imageOffsetX,
      imageOffsetY,
      scale,
      translateX,
      translateY,
      onMove,
    };
  }, [
    x,
    y,
    imageWidth,
    imageHeight,
    imageOffsetX,
    imageOffsetY,
    scale,
    translateX,
    translateY,
    onMove,
  ]);

  const startPosition =
    useRef({
      x: 0,
      y: 0,
    });

  /*
   * ------------------------------------------------
   * Position the handle in SCREEN space.
   * ------------------------------------------------
   *
   * Notice:
   *
   * There is NO scale applied to the handle.
   *
   * Only its position changes as the image
   * underneath it zooms and pans.
   */
  const animatedStyle =
    useAnimatedStyle(() => {
      const currentScale =
        Math.max(
          1,
          scale.value
        );

      const centerX =
        imageWidth / 2;

      const centerY =
        imageHeight / 2;

      const localX =
        x * imageWidth;

      const localY =
        y * imageHeight;

      const screenX =
        imageOffsetX +
        centerX +
        (localX - centerX) *
          currentScale +
        translateX.value;

      const screenY =
        imageOffsetY +
        centerY +
        (localY - centerY) *
          currentScale +
        translateY.value;

      return {
        left:
          screenX -
          (size + 18) / 2,

        top:
          screenY -
          (size + 18) / 2,
      };
    });

  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder:
          () => true,

        onMoveShouldSetPanResponder:
          () => true,

        onPanResponderGrant: () => {
          const {
            x: currentX,
            y: currentY,
          } = propsRef.current;

          startPosition.current = {
            x: currentX,
            y: currentY,
          };
        },

        onPanResponderMove: (
          _event,
          gestureState
        ) => {
          const {
            imageWidth,
            imageHeight,
            onMove,
            scale,
          } = propsRef.current;

          if (
            imageWidth <= 0 ||
            imageHeight <= 0
          ) {
            return;
          }

          /*
           * Finger movement is measured in SCREEN
           * pixels.
           *
           * The image underneath is zoomed by
           * currentScale, so convert screen movement
           * back into unzoomed image coordinates.
           */
          const currentScale =
            Math.max(
              1,
              scale.value
            );

          const deltaX =
            gestureState.dx /
            (
              imageWidth *
              currentScale
            );

          const deltaY =
            gestureState.dy /
            (
              imageHeight *
              currentScale
            );

          const newX =
            Math.max(
              0,
              Math.min(
                1,
                startPosition.current.x +
                  deltaX
              )
            );

          const newY =
            Math.max(
              0,
              Math.min(
                1,
                startPosition.current.y +
                  deltaY
              )
            );

          onMove(
            newX,
            newY
          );
        },

        onPanResponderTerminationRequest:
          () => false,
      }),
    []
  );

  const touchSize =
    size + 18;

  return (
    <Animated.View
      {...panResponder.panHandlers}
      style={[
        styles.touchArea,
        {
          width: touchSize,
          height: touchSize,
        },
        animatedStyle,
      ]}
    >
      <View
        style={[
          styles.handle,
          {
            width: size,
            height: size,
            borderRadius:
              size / 2,
          },
        ]}
      >
        <View
          style={[
            styles.inner,
            {
              width:
                size * 0.35,

              height:
                size * 0.35,

              borderRadius:
                (size * 0.35) / 2,
            },
          ]}
        />
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  touchArea: {
    position: "absolute",

    justifyContent:
      "center",

    alignItems:
      "center",

    zIndex: 20,
  },

  handle: {
    backgroundColor:
      Colors.accent,

    borderWidth: 2,
    borderColor:
      Colors.accentLight,

    justifyContent:
      "center",

    alignItems:
      "center",
  },

  inner: {
    backgroundColor:
      Colors.accentLight,
  },
});