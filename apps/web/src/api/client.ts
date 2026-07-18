import type { ApiClient } from "./types";
import { liveApiClient } from "./liveClient";
import { mockApiClient } from "./mockClient";

export const isDemoMode = import.meta.env.VITE_DEMO_MODE !== "false";
export const apiClient: ApiClient = isDemoMode ? mockApiClient : liveApiClient;
