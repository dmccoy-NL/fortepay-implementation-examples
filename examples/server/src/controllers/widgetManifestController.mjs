import { getAccessToken } from '../getAccessToken.mjs';

/**
 * GET /api/widget/manifest — proxies to Forte GET /payments/v1/widget/manifest.
 */
export async function getWidgetManifest(req, res) {
  try {
    const accessToken = await getAccessToken();
    const forteRes = await fetch(`${process.env.FORTE_API_URL}/payments/v1/widget/manifest`, {
      method: 'GET',
      headers: {
        Accept: 'application/json',
        Authorization: `Bearer ${accessToken}`,
      },
    });
    const json = await forteRes.json();
    return res.status(forteRes.status).json(json);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return res.status(500).json({ message });
  }
}
