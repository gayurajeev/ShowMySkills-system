/** @type {import('next').NextConfig} */
const nextConfig = {
  output: process.env.NODE_ENV === "production" ? "export" : undefined,
  reactStrictMode: true,
  images: {
    unoptimized: true,
  },
  ...(process.env.NODE_ENV !== "production"
    ? {
        rewrites: async () => [
          { source: "/@:username", destination: "/people/profile?id=@:username" },
        ],
      }
    : {}),
};

export default nextConfig;
