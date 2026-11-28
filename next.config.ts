import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // These packages use Node built-ins (net/tls/streams); keep them out of the bundle.
  serverExternalPackages: ["imapflow", "mailparser", "nodemailer", "exceljs", "postgres"],
};

export default nextConfig;
