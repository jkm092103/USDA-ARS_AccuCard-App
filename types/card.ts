export interface CardCalibration {
  width: number;
  height: number;
  units: "mm" | "in";
  source: "user-entered" | "known-template" | "measured";
}

export interface CardCorners {
  topLeft: {
    x: number;
    y: number;
  };
  topRight: {
    x: number;
    y: number;
  };
  bottomRight: {
    x: number;
    y: number;
  };
  bottomLeft: {
    x: number;
    y: number;
  };
}

export interface NormalizedCard {
  sourceImageUri: string;

  originalWidth: number;
  originalHeight: number;

  corners: CardCorners;

  correctedImageUri?: string;

  calibration?: CardCalibration;

  createdAt: string;
}