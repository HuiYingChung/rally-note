import type { NextConfig } from 'next';

const noteRoutes = [
  '/api/voice/transcribe',
  '/api/notes/summarize',
  '/api/notes/reflect',
  '/api/notes/chat-draft',
];
const allRoutes = [
  ...noteRoutes,
  '/api/knowledge/check',
  '/api/knowledge/related',
  '/api/lessons/brief',
  '/api/questions/suggest',
];

const nextConfig: NextConfig = {
  reactStrictMode: true,
  async rewrites() {
    const forwardAll = process.env.SCHOOL_LIVE_AI === '1';
    if (!forwardAll && process.env.SCHOOL_LIVE_NOTES !== '1') return [];

    const rawPort = process.env.SCHOOL_LIVE_PORT ?? '3000';
    const port = Number(rawPort);
    if (!/^\d{1,5}$/u.test(rawPort) || port < 1 || port > 65535) {
      throw new Error('SCHOOL_LIVE_PORT must be an integer from 1 to 65535.');
    }
    const routes = forwardAll ? allRoutes : noteRoutes;
    return {
      beforeFiles: routes.map(source => ({ source, destination: `http://127.0.0.1:${port}${source}` })),
      afterFiles: [],
      fallback: [],
    };
  },
};

export default nextConfig;
