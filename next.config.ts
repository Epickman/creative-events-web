import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // El dominio canónico es www.crve-events.com: crve-events.com → www lo
  // hace Vercel (configuración de dominios). No redirigir www → crve-events.com
  // acá, porque junto con la de Vercel arma un bucle y no abre nada.
  async redirects() {
    return [
      // El link viejo de la política de privacidad tenía tilde
      // (/política-de-privacidad); el slug real va sin tilde.
      {
        source: "/pol%C3%ADtica-de-privacidad",
        destination: "/politica-de-privacidad",
        permanent: true,
      },
    ];
  },
};

export default nextConfig;
