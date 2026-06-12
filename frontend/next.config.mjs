/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  async rewrites() {
    // 前端同源代理到后端，避免本地跨域配置
    const backend = process.env.BACKEND_URL ?? 'http://localhost:3001';
    return [{ source: '/api/:path*', destination: `${backend}/api/:path*` }];
  },
};

export default nextConfig;
