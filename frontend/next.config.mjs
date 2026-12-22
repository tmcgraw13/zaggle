/** @type {import('next').NextConfig} */

// `NEXT_OUTPUT=export` builds a static site into ./out for the iOS/Android apps
// (Capacitor bundles it). Without it, Next runs as a normal web server.
const isAppBuild = process.env.NEXT_OUTPUT === "export";

const nextConfig = {
  ...(isAppBuild ? { output: "export", trailingSlash: true, images: { unoptimized: true } } : {}),
  // Old share links used /room/ABCD; rooms now live at /room?code=ABCD.
  ...(isAppBuild
    ? {}
    : {
        async redirects() {
          return [{ source: "/room/:code([A-Za-z]{1,6})", destination: "/room?code=:code", permanent: true }];
        },
      }),
};

export default nextConfig;
