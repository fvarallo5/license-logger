/// <reference types="vitest/config" />
import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { VitePWA } from "vite-plugin-pwa";

export default defineConfig({
  plugins: [
    react(),
    VitePWA({
      // prompt so instructors aren't mid-lesson when SW swaps (TT pattern)
      registerType: "prompt",
      includeAssets: [
        "brand/favicon.svg",
        "brand/icon-32.png",
        "brand/icon-180.png",
        "brand/icon-192.png",
        "brand/icon-512.png",
        "brand/icon-192-maskable.png",
        "brand/icon-512-maskable.png",
      ],
      manifest: {
        name: "LicenseLogger",
        short_name: "LicenseLogger",
        description: "Driving school desk — board, plan, students, sign-offs.",
        theme_color: "#006B3F",
        background_color: "#FFFFFF",
        display: "standalone",
        start_url: "/",
        icons: [
          { src: "brand/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
          { src: "brand/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
          { src: "brand/icon-192-maskable.png", sizes: "192x192", type: "image/png", purpose: "maskable" },
          { src: "brand/icon-512-maskable.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
        ],
      },
      workbox: {
        navigateFallbackDenylist: [/^\/auth/],
        runtimeCaching: [
          {
            urlPattern: ({ url }) =>
              url.hostname.endsWith("supabase.co") ||
              url.pathname.startsWith("/auth") ||
              url.pathname.includes("/rest/v1") ||
              url.pathname.includes("/functions/v1"),
            handler: "NetworkOnly",
          },
          {
            urlPattern: ({ request }) => request.destination === "image",
            handler: "StaleWhileRevalidate",
            options: { cacheName: "ll-images", expiration: { maxEntries: 64 } },
          },
        ],
      },
    }),
  ],
  build: {
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (!id.includes("node_modules")) return;
          if (id.includes("react-dom") || id.includes("/react/") || id.includes("\\react\\") || id.includes("scheduler")) {
            return "vendor-react";
          }
          if (id.includes("react-router")) return "vendor-router";
          if (id.includes("@supabase")) return "vendor-supabase";
          if (id.includes("leaflet")) return "vendor-leaflet";
          if (id.includes("@fullcalendar")) return "vendor-fullcalendar";
          if (id.includes("lucide-react")) return "vendor-lucide";
        },
      },
    },
    chunkSizeWarningLimit: 500,
  },
  test: {
    environment: "jsdom",
    globals: false,
    setupFiles: [],
    alias: {
      "virtual:pwa-register/react": "/src/test/stubs/pwa-register.ts",
    },
  },
  resolve: {
    alias: {
      // build still uses plugin virtual; tests override above
    },
  },
});
