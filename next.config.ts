import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  reactStrictMode: true,
  async rewrites() {
    if (process.env.SCHOOL_LIVE_NOTES !== '1') return [];

    const noteRoutes = ['/api/voice/transcribe', '/api/notes/summarize'];
    return {
      beforeFiles: noteRoutes.map(source => ({ source, destination: `http://127.0.0.1:3000${source}` })),
      afterFiles: [],
      fallback: [],
    };
  },
};

export default nextConfig;
