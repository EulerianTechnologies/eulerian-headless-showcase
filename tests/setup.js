// Runs before every test file. The live API's per-minute window is shared by the tab's sources
// (module state): each test starts with an empty one, so a test is never slowed by an earlier
// test's calls. tests/live-source.test.js covers the window itself.
import { beforeEach } from 'vitest';
import { resetRateWindow } from '../src/data/liveSource.js';

beforeEach(() => resetRateWindow());
