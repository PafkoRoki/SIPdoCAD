// Konfiguracja Vitest tylko dla generatora og-image (tools/og-image.gen.test.ts)
import { defineConfig, mergeConfig } from 'vitest/config';
import base from '../vite.config';

export default mergeConfig(base, defineConfig({ test: { include: ['tools/**/*.gen.test.ts'] } }));
