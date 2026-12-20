export const IMAGE_QUALITY_THRESHOLDS = {
  minWidth: 250,
  minHeight: 250,
  minLaplacianVariance: 35, // Warn when below this blur metric
  minBrightness: 30,
  maxBrightness: 240,
};

export const LOGIN_SECURITY = {
  maxFailedAttempts: 5,
  lockoutMinutes: 15,
};
