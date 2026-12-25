declare module "virtual:offline-card-revisions" {
  const manifest: { bytes: number; revisions: Record<string, string> };
  export default manifest;
}
