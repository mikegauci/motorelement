export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { validateEnv } = await import("./lib/env");
  validateEnv();

  const { captureServerError } = await import("./lib/observability/server");
  process.on("unhandledRejection", (reason) => {
    void captureServerError(reason, "route", { source: "unhandledRejection" });
  });
}
