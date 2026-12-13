import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const CHROME_PATH = 'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe';
const PORT = 9231;
const TARGET_URL = process.env.VERIFY_URL || 'http://localhost:4173/';
const OUT_PNG = process.argv[2] || path.resolve('yard_capture.png');
const OUT_METRICS = process.argv[3] || path.resolve('yard_metrics.json');

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

async function waitForJson(url, timeoutMs = 15000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(url);
      if (res.ok) return await res.json();
    } catch {
      // retry
    }
    await sleep(250);
  }
  throw new Error(`Timed out waiting for ${url}`);
}

class CDPClient {
  constructor(wsUrl) {
    this.ws = new WebSocket(wsUrl);
    this.nextId = 1;
    this.pending = new Map();
    this.listeners = new Map();
  }

  async connect() {
    await new Promise((resolve, reject) => {
      this.ws.addEventListener('open', resolve, { once: true });
      this.ws.addEventListener('error', reject, { once: true });
    });
    this.ws.addEventListener('message', (ev) => {
      const msg = JSON.parse(String(ev.data));
      if (msg.id && this.pending.has(msg.id)) {
        const { resolve, reject } = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        if (msg.error) reject(new Error(msg.error.message || JSON.stringify(msg.error)));
        else resolve(msg.result);
      } else if (msg.method && this.listeners.has(msg.method)) {
        for (const fn of this.listeners.get(msg.method)) fn(msg.params);
      }
    });
  }

  on(method, fn) {
    if (!this.listeners.has(method)) this.listeners.set(method, []);
    this.listeners.get(method).push(fn);
  }

  send(method, params = {}) {
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.ws.send(JSON.stringify({ id, method, params }));
    });
  }

  async evaluate(expression) {
    const res = await this.send('Runtime.evaluate', {
      expression,
      awaitPromise: true,
      returnByValue: true,
    });
    if (res.exceptionDetails) {
      throw new Error(res.exceptionDetails.text || JSON.stringify(res.exceptionDetails));
    }
    return res.result?.value;
  }

  close() {
    try {
      this.ws.close();
    } catch {
      // ignore
    }
  }
}

async function main() {
  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'tlh-verify-'));
  const chrome = spawn(
    CHROME_PATH,
    [
      '--headless=new',
      `--remote-debugging-port=${PORT}`,
      `--user-data-dir=${userDataDir}`,
      '--window-size=1280,720',
      '--enable-webgl',
      '--ignore-gpu-blocklist',
      '--autoplay-policy=no-user-gesture-required',
      '--no-first-run',
      '--no-default-browser-check',
      'about:blank',
    ],
    { stdio: 'ignore' },
  );

  let cdp = null;
  try {
    await waitForJson(`http://127.0.0.1:${PORT}/json/version`);
    const tabs = await waitForJson(`http://127.0.0.1:${PORT}/json`);
    const pageTab = tabs.find((t) => t.type === 'page') || tabs[0];
    if (!pageTab?.webSocketDebuggerUrl) {
      throw new Error('No debuggable Chrome page tab found');
    }

    cdp = new CDPClient(pageTab.webSocketDebuggerUrl);
    await cdp.connect();

    await cdp.send('Page.enable');
    await cdp.send('Runtime.enable');
    await cdp.send('Network.enable');
    await cdp.send('Log.enable');
    await cdp.send('Emulation.setDeviceMetricsOverride', {
      width: 1280,
      height: 720,
      deviceScaleFactor: 1,
      mobile: false,
    });

    const assetResponses = [];
    const failedAssets = [];
    const consoleErrors = [];

    cdp.on('Network.responseReceived', (p) => {
      const url = p.response?.url || '';
      const status = p.response?.status ?? 0;
      if (/\.(glb|gltf|webp|hdr|png|jpg|jpeg)(\?|$)/i.test(url)) {
        const shortUrl = url.replace(/^https?:\/\/[^/]+/, '');
        assetResponses.push({ url: shortUrl, status, mimeType: p.response?.mimeType || '' });
        if (status >= 400) {
          failedAssets.push({ url: shortUrl, status });
        }
      }
    });

    cdp.on('Runtime.consoleAPICalled', (p) => {
      if (p.type === 'error') {
        const text = (p.args || []).map((a) => a.value ?? a.description ?? '').join(' ');
        consoleErrors.push(text);
      }
    });

    cdp.on('Runtime.exceptionThrown', (p) => {
      consoleErrors.push(p.exceptionDetails?.text || 'Uncaught exception');
    });

    await cdp.send('Page.navigate', { url: TARGET_URL });

    // 1. Wait for MainMenu New Game button and click it
    const clickedStart = await cdp.evaluate(`(async () => {
      const deadline = Date.now() + 20000;
      while (Date.now() < deadline) {
        const btn = document.querySelector('[data-testid="menu-start-btn"]');
        if (btn && !btn.disabled) {
          btn.click();
          return true;
        }
        await new Promise((r) => setTimeout(r, 200));
      }
      return false;
    })()`);

    if (!clickedStart) {
      throw new Error('Timed out waiting for [data-testid="menu-start-btn"]');
    }

    // 2. Wait for loading overlay to finish and Skip Intro button to appear, then click it
    const skippedIntro = await cdp.evaluate(`(async () => {
      const deadline = Date.now() + 60000;
      while (Date.now() < deadline) {
        const skip = document.querySelector('[data-testid="skip-intro-btn"]');
        if (skip) {
          skip.click();
          await new Promise((r) => setTimeout(r, 400));
          return 'clicked-skip';
        }
        await new Promise((r) => setTimeout(r, 250));
      }
      return 'timeout';
    })()`);

    // 3. Wait 5.5 seconds for async yard GLBs, PBR textures & WebGPU vs WebGL2 benchmark to settle
    await sleep(5500);

    // 4. Measure real FPS over 3.0 seconds via requestAnimationFrame & read engine rendering stats
    const perf = await cdp.evaluate(`(async () => {
      let rendererStr = 'unknown';
      try {
        const c = document.createElement('canvas');
        const gl = c.getContext('webgl2') || c.getContext('webgl');
        if (gl) {
          const ext = gl.getExtension('WEBGL_debug_renderer_info');
          rendererStr = ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER);
        }
      } catch {}

      const deltas = [];
      await new Promise((resolve) => {
        let last = performance.now();
        const end = last + 3000;
        function step(now) {
          deltas.push(now - last);
          last = now;
          if (now < end) requestAnimationFrame(step);
          else resolve();
        }
        requestAnimationFrame(step);
      });

      const valid = deltas.slice(2).filter((d) => d > 0 && d < 500);
      const sum = valid.reduce((a, b) => a + b, 0);
      const avgFrameMs = valid.length ? sum / valid.length : 0;
      const avgFps = avgFrameMs > 0 ? 1000 / avgFrameMs : 0;
      const sortedDesc = [...valid].sort((a, b) => b - a);
      const p1Count = Math.max(1, Math.ceil(sortedDesc.length * 0.05));
      const p1AvgMs = sortedDesc.slice(0, p1Count).reduce((a, b) => a + b, 0) / p1Count;
      const p1LowFps = p1AvgMs > 0 ? 1000 / p1AvgMs : 0;

      const m = globalThis.__HTS_METRICS__ || null;
      const engineStats = m ? {
        drawCalls: m.drawCalls,
        triangles: m.triangles,
        loadedTextures: m.loadedTextures,
        loadedGeometries: m.loadedGeometries,
        qualityPreset: m.qualityPreset,
        graphicsTier: m.graphicsTier,
        renderScale: m.renderScale,
        renderWidth: m.renderWidth,
        renderHeight: m.renderHeight,
        rendererType: m.rendererType,
        webgpuSupported: m.webgpuSupported,
        webgpuBenchmarkSummary: m.webgpuBenchmarkSummary ?? null,
        webgpuAvgMs: m.webgpuAvgMs ?? null,
        webgl2AvgMs: m.webgl2AvgMs ?? null,
        postFxMode: m.postFxMode,
        hdriActive: m.hdriActive,
        vegetationInstances: m.vegetationInstances,
      } : null;

      return {
        renderer: rendererStr,
        samples: valid.length,
        avgFrameMs: Number(avgFrameMs.toFixed(2)),
        avgFps: Number(avgFps.toFixed(1)),
        p1LowFps: Number(p1LowFps.toFixed(1)),
        engineStats,
      };
    })()`);

    // 5. Capture crisp 1280x720 screenshot BEFORE invoking on-demand WebGPU benchmark
    const shot = await cdp.send('Page.captureScreenshot', { format: 'png' });
    fs.mkdirSync(path.dirname(OUT_PNG), { recursive: true });
    fs.writeFileSync(OUT_PNG, Buffer.from(shot.data, 'base64'));

    // 6. Run on-demand Three.js WebGPURenderer vs WebGL2 benchmark cleanly after gameplay capture
    const webgpuBenchmark = await cdp.evaluate(`(async () => {
      if (typeof globalThis.__TLH_RUN_GPU_BENCHMARK__ === 'function') {
        return await globalThis.__TLH_RUN_GPU_BENCHMARK__();
      }
      return null;
    })()`);
    if (webgpuBenchmark && perf) {
      perf.webgpuBenchmark = webgpuBenchmark;
    }

    const uniqueGlbs = [...new Set(assetResponses.filter((a) => a.url.endsWith('.glb') && a.status === 200).map((a) => a.url))].sort();
    const uniqueWebps = [...new Set(assetResponses.filter((a) => a.url.endsWith('.webp') && a.status === 200).map((a) => a.url))].sort();

    const report = {
      url: TARGET_URL,
      capturedAt: new Date().toISOString(),
      skippedIntro,
      perf,
      loadedGlbCount: uniqueGlbs.length,
      loadedWebpCount: uniqueWebps.length,
      loadedGlbs: uniqueGlbs,
      loadedWebps: uniqueWebps,
      failedAssets,
      consoleErrors,
    };

    fs.mkdirSync(path.dirname(OUT_METRICS), { recursive: true });
    fs.writeFileSync(OUT_METRICS, JSON.stringify(report, null, 2));
    console.log(JSON.stringify({
      outPng: OUT_PNG,
      outMetrics: OUT_METRICS,
      skippedIntro,
      perf,
      loadedGlbCount: uniqueGlbs.length,
      loadedWebpCount: uniqueWebps.length,
      failedAssetsCount: failedAssets.length,
      consoleErrorsCount: consoleErrors.length,
    }, null, 2));
  } finally {
    if (cdp) cdp.close();
    chrome.kill('SIGKILL');
    await sleep(400);
    try {
      fs.rmSync(userDataDir, { recursive: true, force: true });
    } catch {
      // ignore temp cleanup lock
    }
  }
}

main().catch((err) => {
  console.error('CAPTURE FAILED:', err);
  process.exit(1);
});
