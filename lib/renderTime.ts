import { cache } from "react";

// Server components in the same render should agree on time-sensitive decisions.
export const renderTime = cache(() => Date.now());
