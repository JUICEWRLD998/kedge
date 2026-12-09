// Headers every page and route gets. The app is never meant to be framed, and talks only to itself from the browser.
const headers = [
  { key: 'X-Content-Type-Options', value: 'nosniff' },
  { key: 'X-Frame-Options', value: 'DENY' },
  { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
  { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=(), payment=()' },
  { key: 'Strict-Transport-Security', value: 'max-age=31536000; includeSubDomains' },
];

/** @type {import("next").NextConfig} */
const nextConfig = {
  async redirects() {
    return [
      { source: "/rules", destination: "/how", permanent: false },
      { source: "/run/:id", destination: "/proof", permanent: false },
      { source: "/loan/:id", destination: "/proof", permanent: false },
    ];
  },
  async headers() {
    return [{ source: '/:path*', headers }];
  },
};
export default nextConfig;
