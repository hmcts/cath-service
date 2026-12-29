import { refreshSdpView, SDP_VIEWS, type SdpView } from "./queries.js";

// Each view is refreshed on its own so one failure does not stop, or roll back, the others.
export async function refreshSdpViews(): Promise<ViewRefreshResult[]> {
  const results: ViewRefreshResult[] = [];

  for (const view of SDP_VIEWS) {
    results.push(await refreshView(view));
  }

  return results;
}

async function refreshView(view: SdpView): Promise<ViewRefreshResult> {
  try {
    await refreshSdpView(view);
    return { view };
  } catch (error) {
    return { view, error: error instanceof Error ? error.message : String(error) };
  }
}

export interface ViewRefreshResult {
  view: SdpView;
  error?: string;
}
