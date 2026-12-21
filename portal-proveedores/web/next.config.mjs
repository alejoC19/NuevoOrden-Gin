/** @type {import('next').NextConfig} */
// pdf-parse (lectura de PDF en el servidor) trae pdfjs: se deja fuera del bundle
export default { reactStrictMode: true, serverExternalPackages: ["pdf-parse"] };
