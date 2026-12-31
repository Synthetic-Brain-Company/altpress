// Vite gives the address a font file is served from when its import ends in `?url`.
declare module "*.woff2?url" {
  const url: string;
  export default url;
}
