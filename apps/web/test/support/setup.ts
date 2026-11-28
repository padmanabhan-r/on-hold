// Runs before every apps/web test file (jsdom): the React Flow shims, and
// unmounting what each test rendered, since Vitest globals are off.
import { cleanup } from '@testing-library/react';
import { afterEach } from 'vitest';
import { installReactFlowShims } from './react-flow-shims.ts';

installReactFlowShims();

afterEach(() => {
  cleanup();
});
