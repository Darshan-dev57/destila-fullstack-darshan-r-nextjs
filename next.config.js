/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  // better-sqlite3 ships a native .node addon; keep it unbundled on the server.
  serverExternalPackages: ["better-sqlite3"],
}

module.exports = nextConfig
