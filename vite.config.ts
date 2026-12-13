import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'node:path';

const rootDir = import.meta.dirname;

export const projectAliases = {
  '@': path.resolve(rootDir, 'src'),
  '@core': path.resolve(rootDir, 'src/core'),
  '@rendering': path.resolve(rootDir, 'src/rendering'),
  '@physics': path.resolve(rootDir, 'src/physics'),
  '@world': path.resolve(rootDir, 'src/world'),
  '@vehicles': path.resolve(rootDir, 'src/vehicles'),
  '@controls': path.resolve(rootDir, 'src/controls'),
  '@audio': path.resolve(rootDir, 'src/audio'),
  '@workers': path.resolve(rootDir, 'src/workers'),
  '@optimization': path.resolve(rootDir, 'src/optimization'),
  '@gameplay': path.resolve(rootDir, 'src/gameplay'),
  '@stores': path.resolve(rootDir, 'src/stores'),
  '@components': path.resolve(rootDir, 'src/components'),
  '@screens': path.resolve(rootDir, 'src/screens'),
  '@hooks': path.resolve(rootDir, 'src/hooks'),
  '@utils': path.resolve(rootDir, 'src/utils'),
};

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: projectAliases,
  },
  worker: {
    format: 'es',
  },
  optimizeDeps: {
    exclude: ['@dimforge/rapier3d-compat'],
  },
  build: {
    target: 'es2022',
    sourcemap: false,
    chunkSizeWarningLimit: 4500,
    rollupOptions: {
      output: {
        manualChunks(id: string): string | undefined {
          const normalized = id.replace(/\\/g, '/');
          if (
            normalized.includes('node_modules/three/build/three.webgpu') ||
            normalized.includes('node_modules/three/build/three.tsl')
          ) {
            return 'vendor-three-webgpu';
          }
          if (normalized.includes('node_modules/three/')) {
            return 'vendor-three';
          }
          if (normalized.includes('node_modules/@dimforge/rapier3d-compat')) {
            return 'vendor-rapier';
          }
          if (
            normalized.includes('node_modules/react/') ||
            normalized.includes('node_modules/react-dom/')
          ) {
            return 'vendor-react';
          }
          if (
            normalized.includes('node_modules/howler/') ||
            normalized.includes('node_modules/zustand/') ||
            normalized.includes('node_modules/comlink/') ||
            normalized.includes('node_modules/simplex-noise/')
          ) {
            return 'vendor-utils';
          }
          return undefined;
        },
      },
    },
  },
});
