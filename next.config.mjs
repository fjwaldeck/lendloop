/** @type {import('next').NextConfig} */
const nextConfig = {
  // Standalone output keeps the docker image small (see Dockerfile).
  output: "standalone",
  // Linting is not part of this project's bar; typecheck and tests are.
  eslint: { ignoreDuringBuilds: true },
  poweredByHeader: false,
};

export default nextConfig;
