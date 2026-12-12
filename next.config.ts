import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  serverExternalPackages: ['node:sqlite', 'exceljs', 'jspdf', 'jspdf-autotable'],
};

export default nextConfig;
