declare module "virtual:offline-resource-revisions" {
  const manifest: { bytes: number; revisions: Record<string, string> };
  export default manifest;
}
