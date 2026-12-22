/** @type {import('next').NextConfig} */
const nextConfig = {
  images: { unoptimized: true },
  // Lets you test `npm run dev` from your phone on the same Wi-Fi.
  allowedDevOrigins: ['10.0.0.215', '10.0.0.*', '192.168.*.*'],
  experimental: {
    // Room for up to 3 photos (the quote form shrinks each to about 180 KB first).
    serverActions: { bodySizeLimit: '2mb' },
  },
};

export default nextConfig;
