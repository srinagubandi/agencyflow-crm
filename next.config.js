/** @type {import('next').NextConfig} */
const nextConfig = {
  // No standalone output — Railway runs next start directly
  images: { unoptimized: true },
  eslint: { ignoreDuringBuilds: true },
};
module.exports = nextConfig;
