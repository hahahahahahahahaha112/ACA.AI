import 'dotenv/config';
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GoogleGenAI } from '@google/genai';
import { buildAndroidBundle } from './server/androidBundle.ts';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';

const ALLOWED_ATTACHMENT_MIME_PREFIXES = ['image/', 'audio/', 'video/', 'text/'];
const ALLOWED_ATTACHMENT_MIME_EXACT = new Set(['application/pdf', 'application/json', 'application/xml']);
const MAX_BASE64_BYTES = 12 * 1024 * 1024;
const MAX_TOTAL_ATTACHMENT_BYTES = 20 * 1024 * 1024;
const CHAT_MODEL = process.env.GEMINI_MODEL?.trim() || 'gemini-4-hydrogen';
const IMAGE_MODEL = process.env.GEMINI_IMAGE_MODEL?.trim() || 'gemini-nano-banana-3';
const AI_TIMEOUT_MS = Number.isFinite(Number(process.env.ACA_AI_TIMEOUT_MS))
  ? Math.min(180000, Math.max(15000, Number(process.env.ACA_AI_TIMEOUT_MS)))
  : 150000;

type RateBucket = { count: number; resetAt: number };
const rateBuckets = new Map<string, RateBucket>();
const globalRateBuckets = new Map<string, RateBucket>();

function rateLimit(maxRequests: number, windowMs: number, globalMaxRequests: number) {
  const safeMaxRequests = Number.isFinite(maxRequests) ? Math.max(1, Math.floor(maxRequests)) : 20;
  const safeWindowMs = Number.isFinite(windowMs) ? Math.max(1000, Math.floor(windowMs)) : 600000;
  return (req: express.Request, res: express.Response, next: express.NextFunction) => {
    const now = Date.now();
    const clientIp = req.ip || req.socket.remoteAddress || 'unknown';
    const key = `${req.path}:${clientIp}`;
    let globalBucket = globalRateBuckets.get(req.path);
    if (!globalBucket || globalBucket.resetAt <= now) {
      globalBucket = { count: 0, resetAt: now + safeWindowMs };
      globalRateBuckets.set(req.path, globalBucket);
    }
    const safeGlobalMax = Number.isFinite(globalMaxRequests) ? Math.max(1, Math.floor(globalMaxRequests)) : 1000;
    if (globalBucket.count >= safeGlobalMax) {
      res.setHeader('Retry-After', String(Math.max(1, Math.ceil((globalBucket.resetAt - now) / 1000))));
      res.status(503).json({ error: 'Layanan sedang mencapai batas pemakaian sementara. Coba lagi beberapa saat.', code: 'GLOBAL_RATE_LIMITED' });
      return;
    }
    let bucket = rateBuckets.get(key);
    if (!bucket || bucket.resetAt <= now) {
      bucket = { count: 0, resetAt: now + safeWindowMs };
      rateBuckets.set(key, bucket);
    }
    if (bucket.count >= safeMaxRequests) {
      res.setHeader('Retry-After', String(Math.max(1, Math.ceil((bucket.resetAt - now) / 1000))));
      res.status(429).json({ error: 'Batas penggunaan sementara tercapai. Silakan tunggu sebentar lalu coba lagi.', code: 'RATE_LIMITED' });
      return;
    }
    bucket.count += 1;
    globalBucket.count += 1;
    if (rateBuckets.size > 1000) {
      for (const [entryKey, entry] of rateBuckets) if (entry.resetAt <= now) rateBuckets.delete(entryKey);
    }
    next();
  };
}

function isAllowedMime(mime: unknown): mime is string {
  if (typeof mime !== 'string' || !mime.trim()) return false;
  const clean = mime.toLowerCase().split(';')[0].trim();
  if (ALLOWED_ATTACHMENT_MIME_EXACT.has(clean)) return true;
  return ALLOWED_ATTACHMENT_MIME_PREFIXES.some((prefix) => clean.startsWith(prefix));
}

function sanitizeErrorMessage(err: unknown): string {
  const raw = err instanceof Error ? err.message : 'Gagal menghubungi layanan AI.';
  // Strip potential secrets, paths, or verbose stack traces
  return raw
    .replace(/(?:AIza|sk-|Bearer\s+)[A-Za-z0-9._-]+/gi, '[redacted]')
    .replace(/(?:gemini|google\s*genai|generativelanguage\.googleapis\.com)[\w./:-]*/gi, 'layanan AI')
    .replace(/\/[a-zA-Z0-9._/-]{12,}/g, '[path]')
    .split('\n')[0]
    .slice(0, 220);
}

function getSystemInstruction(mode: string): string {
  const base =
    'Anda adalah ACA.AI oleh LTF GROUP, asisten AI berbahasa Indonesia yang tenang, ringkas, akurat, dan praktis. ' +
    'Fokus membantu percakapan harian, pemrograman, ringkasan teks, penjelasan konsep, dan pekerjaan kreatif. ' +
    'Jangan mengklaim memiliki akses ke perangkat lokal atau menjalankan tindakan di luar kemampuan layanan yang benar-benar tersedia. ' +
    'Format jawaban secara rapi dengan daftar bernomor atau blok kode bertanda bahasa bila relevan.';

  switch (mode) {
    case 'code':
      return `${base} Pengguna memilih mode Buat Kode. Berikan kode bersih, aman, siap pakai, disertai penjelasan singkat.`;
    case 'summarize':
      return `${base} Pengguna memilih mode Ringkas Teks. Sajikan ringkasan inti dalam poin-poin singkat yang mudah dipindai.`;
    case 'web':
      return `${base} Gunakan alat pencarian web untuk memeriksa informasi terbaru. Pisahkan fakta dari inferensi, sertakan tautan sumber relevan, dan jangan mengarang hasil pencarian.`;
    case 'voice':
      return `${base} Pengguna menggunakan Voice Mode. Jawab ringkas, alami, dan ramah dibacakan.`;
    default:
      return base;
  }
}

function createGeminiClient() {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) return null;
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'ACA.AI/2.3.0' } },
  });
}

async function startServer() {
  const app = express();
  app.disable('x-powered-by');
  if (process.env.TRUST_PROXY === 'true') app.set('trust proxy', 1);
  app.use((req, res, next) => {
    if (req.path.startsWith('/api/')) res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('Permissions-Policy', 'camera=(self), microphone=(self), geolocation=()');
    next();
  });
  app.use(express.json({ limit: '28mb', strict: true }));

  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      service: 'ACA.AI',
      brand: 'LTF GROUP',
      streaming: true,
      aiAvailable: Boolean(process.env.GEMINI_API_KEY),
      timestamp: new Date().toISOString(),
    });
  });

  app.post('/api/chat', rateLimit(Number(process.env.ACA_RATE_LIMIT_CHAT || 20), Number(process.env.ACA_RATE_LIMIT_WINDOW_MS || 600000), Number(process.env.ACA_RATE_LIMIT_GLOBAL_CHAT || 1000)), async (req, res) => {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), AI_TIMEOUT_MS);
    let heartbeatTimer: ReturnType<typeof setInterval> | null = null;
    // IMPORTANT: listen on res 'close', NOT req 'close' (Node 18+ fires req 'close' right after body read)
    res.on('close', () => {
      if (!res.writableEnded) controller.abort();
    });

    const wantsStream = req.body?.stream !== false && req.body?.mode !== 'web';

    try {
      const body = req.body ?? {};
      const message = typeof body.message === 'string' ? body.message.trim() : '';
      const requestedMode = typeof body.mode === 'string' ? body.mode : 'chat';
      const mode = ['chat', 'code', 'summarize', 'web', 'voice'].includes(requestedMode) ? requestedMode : 'chat';
      const history = Array.isArray(body.history) ? body.history.slice(-10) : [];
      const attachments = Array.isArray(body.attachments) ? body.attachments : [];
      if (attachments.length > 4) {
        clearTimeout(timeoutId);
        res.status(400).json({ error: 'Maksimal 4 lampiran dalam satu pesan.' });
        return;
      }

      if (!message && attachments.length === 0) {
        clearTimeout(timeoutId);
        res.status(400).json({ error: 'Pesan atau lampiran tidak boleh kosong.' });
        return;
      }

      if (message.length > 12000) {
        clearTimeout(timeoutId);
        res.status(400).json({ error: 'Pesan melebihi batas 12.000 karakter.' });
        return;
      }

      const ai = createGeminiClient();
      if (!ai) {
        clearTimeout(timeoutId);
        res.status(503).json({
          error:
            'Layanan AI belum dikonfigurasi oleh pengelola aplikasi. Silakan coba lagi nanti.',
          code: 'AI_SERVICE_UNAVAILABLE',
        });
        return;
      }

      const contentBlocks: Array<Record<string, unknown>> = [];
      let totalAttachmentBytes = 0;

      for (const att of attachments) {
        if (!att || typeof att !== 'object') continue;
        const mime = att.mimeType;
        const data = typeof att.dataBase64 === 'string' ? att.dataBase64 : '';
        if (!data) {
          clearTimeout(timeoutId);
          res.status(400).json({ error: 'Data lampiran kosong.' });
          return;
        }
        const name = typeof att.name === 'string' ? att.name.slice(0, 120) : 'lampiran';

        if (!isAllowedMime(mime)) {
          clearTimeout(timeoutId);
          res.status(400).json({ error: `Tipe lampiran tidak didukung: ${String(mime)}` });
          return;
        }
        if (data && !/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(data)) {
          clearTimeout(timeoutId);
          res.status(400).json({ error: `Data lampiran "${name}" tidak valid.` });
          return;
        }
        const padding = data.endsWith('==') ? 2 : data.endsWith('=') ? 1 : 0;
        const approxBytes = Math.max(0, Math.floor((data.length * 3) / 4) - padding);
        totalAttachmentBytes += approxBytes;
        if (approxBytes > MAX_BASE64_BYTES) {
          clearTimeout(timeoutId);
          res.status(400).json({ error: `Lampiran "${name}" terlalu besar untuk dikirim ke AI (maks 12 MB).` });
          return;
        }

        if (totalAttachmentBytes > MAX_TOTAL_ATTACHMENT_BYTES) {
          clearTimeout(timeoutId);
          res.status(413).json({ error: 'Total ukuran lampiran melebihi 20 MB per pesan.' });
          return;
        }

        if (data) {
          const cleanMime = mime.toLowerCase().split(';')[0].trim();
          if (cleanMime.startsWith('image/')) {
            contentBlocks.push({ type: 'image', mime_type: cleanMime, data });
          } else if (cleanMime.startsWith('audio/')) {
            contentBlocks.push({ type: 'audio', mime_type: cleanMime, data });
          } else if (cleanMime.startsWith('video/')) {
            contentBlocks.push({ type: 'video', mime_type: cleanMime, data });
          } else if (cleanMime === 'application/pdf') {
            contentBlocks.push({ type: 'document', mime_type: cleanMime, data });
          } else {
            contentBlocks.push({
              type: 'text',
              text: `[Lampiran file: ${name} (${cleanMime})]\n${Buffer.from(data, 'base64').toString('utf8').slice(0, 6000)}`,
            });
          }
        }
      }

      if (message) {
        contentBlocks.push({ type: 'text', text: message });
      }
      if (contentBlocks.length === 0) {
        clearTimeout(timeoutId);
        res.status(400).json({ error: 'Pesan atau isi lampiran tidak boleh kosong.' });
        return;
      }

      const conversationInput: Array<Record<string, unknown>> = [];
      for (const item of history) {
        if (!item || typeof item !== 'object') continue;
        const role = item.role === 'assistant' ? 'model_output' : 'user_input';
        const text = typeof item.text === 'string' ? item.text.slice(0, 4000) : '';
        if (!text) continue;
        conversationInput.push({
          type: role,
          content: [{ type: 'text', text }],
        });
      }

      conversationInput.push({
        type: 'user_input',
        content: contentBlocks,
      });

      if (wantsStream) {
        res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
        res.setHeader('Cache-Control', 'no-cache, no-transform');
        res.setHeader('Connection', 'keep-alive');
        res.setHeader('X-Accel-Buffering', 'no');
        res.flushHeaders?.();
        heartbeatTimer = setInterval(() => {
          if (!res.writableEnded && !res.destroyed) res.write(': keep-alive\n\n');
        }, 15000);

        const sendEvent = (payload: Record<string, unknown>) => {
          if (!res.writableEnded && !res.destroyed) {
            res.write(`data: ${JSON.stringify(payload)}\n\n`);
          }
        };

        sendEvent({ type: 'start' });

        const stream = await ai.interactions.create(
          {
            model: CHAT_MODEL,
            input: conversationInput as never,
            system_instruction: getSystemInstruction(mode),
            generation_config: { thinking_level: 'low' },
            ...(mode === 'web' ? { tools: [{ type: 'google_search' }] } : {}),
            stream: true,
            store: false,
          },
          { signal: controller.signal }
        );

        let fullText = '';
        for await (const event of stream) {
          if (controller.signal.aborted || res.writableEnded || res.destroyed) break;
          if (event.event_type === 'error') {
            const streamError = (event as { error?: { message?: string } }).error?.message;
            throw new Error(streamError || 'Layanan AI gagal memproses permintaan.');
          }
          if (event.event_type === 'step.delta' && event.delta?.type === 'text' && event.delta.text) {
            fullText += event.delta.text;
            sendEvent({ type: 'delta', text: event.delta.text });
          }
        }

        clearTimeout(timeoutId);
        if (heartbeatTimer) clearInterval(heartbeatTimer);
        heartbeatTimer = null;

        if (!controller.signal.aborted && !res.writableEnded) {
          if (!fullText.trim()) {
            sendEvent({ type: 'error', error: 'Respon AI kosong. Silakan kirim ulang.' });
          } else {
            sendEvent({
              type: 'done',
              timestamp: new Date().toISOString(),
            });
          }
          res.end();
        }
        return;
      }

      const interaction = await ai.interactions.create(
        {
          model: CHAT_MODEL,
          input: conversationInput as never,
          system_instruction: getSystemInstruction(mode),
          generation_config: { thinking_level: 'low' },
          ...(mode === 'web' ? { tools: [{ type: 'google_search' }] } : {}),
          store: false,
        },
        { signal: controller.signal }
      );

      clearTimeout(timeoutId);

      const text = interaction.output_text?.trim() ?? '';
      if (!text) {
        res.status(502).json({ error: 'Respon AI kosong. Silakan coba kirim ulang.' });
        return;
      }

      let citationBlock = '';
      if (mode === 'web') {
        const steps = (interaction as unknown as {
          steps?: Array<{ type?: string; content?: Array<{ type?: string; annotations?: Array<{ type?: string; title?: string; url?: string }> }> }>;
        }).steps ?? [];
        const citations = new Map<string, string>();
        for (const step of steps) {
          if (step.type !== 'model_output') continue;
          for (const content of step.content ?? []) {
            if (content.type !== 'text') continue;
            for (const annotation of content.annotations ?? []) {
              if (annotation.type !== 'url_citation' || !annotation.url) continue;
              try {
                const url = new URL(annotation.url);
                if (url.protocol !== 'https:') continue;
                const title = (annotation.title || url.hostname).replace(/[\[\]()*`]/g, '').slice(0, 100);
                citations.set(url.toString(), title || url.hostname);
              } catch { /* ignore malformed citations */ }
            }
          }
        }
        if (citations.size) {
          citationBlock = `\n\nSumber:\n${[...citations.entries()].slice(0, 8).map(([url, title]) => `- [${title}](${url})`).join('\n')}`;
        }
      }
      res.json({
        ok: true,
        text: `${text}${citationBlock}`,
        timestamp: new Date().toISOString(),
      });
    } catch (err: unknown) {
      clearTimeout(timeoutId);
      if (heartbeatTimer) clearInterval(heartbeatTimer);
      const e = err as { name?: string; status?: number; message?: string };
      const isAbort = e?.name === 'AbortError' || controller.signal.aborted;

      let message = 'Gagal menghubungi layanan AI. Periksa koneksi lalu coba lagi.';
      let status = typeof e?.status === 'number' && e.status >= 400 && e.status < 600 ? e.status : 500;

      if (isAbort) {
        message = 'Permintaan dibatalkan atau melebihi batas waktu.';
        status = 499;
      } else if (status === 401 || status === 403 || (e?.message || '').includes('API_KEY_INVALID')) {
        message = 'Layanan AI menolak kredensial server. Pengelola aplikasi perlu memeriksa konfigurasi API.';
      } else if (status === 404) {
        message = 'Konfigurasi model layanan AI tidak ditemukan. Pengelola aplikasi perlu memeriksa konfigurasi server.';
      } else if (status === 429) {
        message = 'Kuota permintaan AI sedang penuh. Tunggu beberapa saat lalu coba lagi.';
      } else if (status === 400) {
        message = 'Permintaan AI tidak dapat diproses. Periksa isi pesan atau lampiran lalu coba lagi.';
      } else if (status >= 500) {
        message = 'Layanan AI sedang mengalami gangguan. Coba lagi beberapa saat.';
      } else {
        message = sanitizeErrorMessage(err);
      }

      if (res.headersSent) {
        if (!res.writableEnded && !res.destroyed) {
          res.write(`data: ${JSON.stringify({ type: 'error', error: message })}\n\n`);
          res.end();
        }
        return;
      }

      res.status(status).json({ error: message });
    }
  });

  app.post('/api/generate-image', rateLimit(Number(process.env.ACA_RATE_LIMIT_IMAGE || 5), Number(process.env.ACA_RATE_LIMIT_WINDOW_MS || 600000), Number(process.env.ACA_RATE_LIMIT_GLOBAL_IMAGE || 100)), async (req, res) => {
    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), AI_TIMEOUT_MS);
    res.on('close', () => {
      if (!res.writableEnded) controller.abort();
    });

    try {
      const prompt = typeof req.body?.prompt === 'string' ? req.body.prompt.trim() : '';
      if (!prompt || prompt.length > 2000) {
        clearTimeout(timeoutId);
        res.status(400).json({ error: 'Prompt gambar harus 1–2.000 karakter.' });
        return;
      }

      const ai = createGeminiClient();
      if (!ai) {
        clearTimeout(timeoutId);
        res.status(503).json({
          error: 'Layanan gambar AI belum dikonfigurasi oleh pengelola aplikasi.',
          code: 'AI_SERVICE_UNAVAILABLE',
        });
        return;
      }

      const interaction = await ai.interactions.create(
        {
          model: IMAGE_MODEL,
          input: prompt,
          response_format: {
            type: 'image',
            aspect_ratio: '1:1',
          },
          store: false,
        },
        { signal: controller.signal }
      );

      clearTimeout(timeoutId);
      const img = interaction.output_image;
      if (!img?.data) {
        res.status(502).json({ error: 'Model tidak mengembalikan data gambar. Coba perjelas prompt Anda.' });
        return;
      }

      const mimeType = img.mime_type || 'image/png';
      res.json({
        ok: true,
        imageUrl: `data:${mimeType};base64,${img.data}`,
        mimeType,
        timestamp: new Date().toISOString(),
      });
    } catch (err: unknown) {
      clearTimeout(timeoutId);
      const e = err as { name?: string; status?: number; message?: string };
      if (e?.name === 'AbortError' || controller.signal.aborted) {
        res.status(499).json({ error: 'Pembuatan gambar dibatalkan atau melebihi batas waktu.' });
        return;
      }
      const status = typeof e?.status === 'number' && e.status >= 400 && e.status < 600 ? e.status : 500;
      const msg =
        status === 429 || status === 403
          ? 'Kuota atau izin model gambar sedang tidak tersedia. Silakan coba lagi nanti.'
          : sanitizeErrorMessage(err);
      res.status(status).json({ error: msg });
    }
  });

  app.get('/api/android/manifest-info', async (_req, res) => {
    try {
      const { info } = await buildAndroidBundle();
      res.json(info);
    } catch {
      res.status(500).json({ error: 'Gagal menyiapkan metadata paket Android.' });
    }
  });

  app.get('/api/android/bundle', async (_req, res) => {
    try {
      const { buffer, info } = await buildAndroidBundle();
      res.setHeader('Content-Type', 'application/zip');
      res.setHeader('Content-Disposition', `attachment; filename="${info.bundleFileName}"`);
      res.setHeader('Content-Length', String(buffer.byteLength));
      res.setHeader('X-Content-SHA256', info.bundleSha256);
      res.setHeader('Cache-Control', 'no-store');
      res.send(buffer);
    } catch {
      res.status(500).json({ error: 'Gagal membangun arsip proyek Android.' });
    }
  });

  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    if (fs.existsSync(distPath)) {
      app.use(express.static(distPath));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distPath, 'index.html'));
      });
    }
  }

  app.use((err: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    const error = err as { type?: string };
    if (error?.type === 'entity.too.large') {
      res.status(413).json({ error: 'Permintaan terlalu besar. Kurangi ukuran lampiran.' });
      return;
    }
    if (error?.type === 'entity.parse.failed') {
      res.status(400).json({ error: 'Format JSON permintaan tidak valid.' });
      return;
    }
    res.status(500).json({ error: 'Terjadi kesalahan internal server.' });
  });

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`ACA.AI server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start ACA.AI server:', err);
  process.exit(1);
});
