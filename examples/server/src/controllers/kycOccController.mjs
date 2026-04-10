import { getAccessToken } from '../getAccessToken.mjs';

/**
 * POST /api/kyc/occ/start — proxies to Forte POST /compliance/v2/kyc (OCC_RULES_ENGINE + SIWE).
 */
export async function postOccStart(req, res) {
  try {
    const { address, message, signature, chainName } = req.body;
    const accessToken = await getAccessToken();
    const level = Number(process.env.KYC_ACCESS_LEVEL ?? '1');
    const forteRes = await fetch(`${process.env.FORTE_API_URL}/compliance/v2/kyc`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${accessToken}`,
      },
      body: JSON.stringify({
        action: { level, type: 'OCC_RULES_ENGINE' },
        customer: {
          external_id: address,
          wallet: {
            address,
            blockchain: chainName,
            siwe: { message, signature },
          },
        },
      }),
    });
    const json = await forteRes.json();
    return res.status(forteRes.status).json(json);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return res.status(500).json({ message });
  }
}
