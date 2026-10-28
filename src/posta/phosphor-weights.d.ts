// One Phosphor weight's SVGs by file name ("heart-fill"), made by
// postaPhosphorWeightsPlugin in vite.config.ts.
declare module "virtual:phosphor-weight/*" {
  const svgs: Readonly<Record<string, string>>;
  export default svgs;
}
