export interface AppEnvConfig {
  appName: string;
  enableDebug: boolean;
  assetBaseUrl: string;
  dracoDecoderPath: string;
  ktx2TranscoderPath: string;
  isDev: boolean;
  isProd: boolean;
}

const metaEnv = typeof import.meta !== 'undefined' && import.meta.env ? import.meta.env : undefined;

export const env: AppEnvConfig = {
  appName: metaEnv?.VITE_APP_NAME ?? 'Himalayan Truck Simulator 3D',
  enableDebug: metaEnv?.VITE_ENABLE_DEBUG === 'true',
  assetBaseUrl: metaEnv?.VITE_ASSET_BASE_URL ?? '/',
  dracoDecoderPath: metaEnv?.VITE_DRACO_DECODER_PATH ?? '/assets/draco/',
  ktx2TranscoderPath: metaEnv?.VITE_KTX2_TRANSCODER_PATH ?? '/assets/basis/',
  isDev: Boolean(metaEnv?.DEV),
  isProd: Boolean(metaEnv?.PROD),
};
