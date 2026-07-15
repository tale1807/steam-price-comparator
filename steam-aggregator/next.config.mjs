/** @type {import('next').NextConfig} */
const nextConfig = {
  // Emits .next/standalone: the server plus only the node_modules it actually
  // traces. The Docker image copies that instead of installing dependencies,
  // which matters on a 2 GB VPS where `npm ci` is the slowest, fattest step.
  output: 'standalone',
};

export default nextConfig;
