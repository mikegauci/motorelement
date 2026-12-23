const port = Number(process.env.SMOKE_PORT || 3100);
const stubPort = Number(process.env.SMOKE_PRINTIFY_STUB_PORT || 4010);

export const SMOKE = {
  port,
  baseUrl: `http://localhost:${port}`,
  printifyStubUrl: `http://127.0.0.1:${stubPort}`,
  webhookSecret: "whsec_smoke_local_only",
  productSlug: "custom-car-t-shirt",
  hoodieSlug: "custom-car-hoodie",
};
