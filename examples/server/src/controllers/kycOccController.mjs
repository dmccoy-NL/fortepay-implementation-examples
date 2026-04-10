import { getAccessToken } from '../getAccessToken.mjs';

/**
 * POST /api/kyc/occ/start — proxies to Forte POST /compliance/v2/kyc (OCC_RULES_ENGINE + SIWE).
 */
export async function postOccStart(req, res) {
  try {
    const { address, message, signature, chainName } = req.body;
    const accessToken = await getAccessToken();
    const level = String(Number(process.env.KYC_ACCESS_LEVEL ?? 1));
    const url = `${process.env.FORTE_API_URL}/compliance/v2/kyc`;
    const payload = {
      action: { level, type: 'OCC_RULES_ENGINE' },
      customer: {
        external_id: address,
        wallet: {
          address,
          blockchain: chainName,
          siwe: { message, signature },
        },
      },
    };

    console.log('[kyc/occ/start] Forte request', {
      url,
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${accessToken}`,
      },
      body: JSON.stringify(payload),
    });

    const forteRes = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${accessToken}`,
      },
      // body: JSON.stringify({
      //   action: { level, type: 'OCC_RULES_ENGINE' },
      //   customer: {
      //     external_id: address,
      //     wallet: {
      //       address,
      //       blockchain: chainName,
      //       siwe: { signature },
      //     }
      //   }
      // }),
      body: JSON.stringify(payload),
    });

    const rawBody = await forteRes.text();
    const contentType = forteRes.headers.get('content-type') ?? '';


    console.log('[kyc/occ/start] Forte response', {
      status: forteRes.status,
      statusText: forteRes.statusText,
      contentType,
      bodyPreview: rawBody.slice(0, 800),
    });

    const looksJson = contentType.includes('application/json') || rawBody.trimStart().startsWith('{');
    if (looksJson) {
      try {
        const json = JSON.parse(rawBody);
        return res.status(forteRes.status).json(json);
      } catch {
        return res.status(forteRes.status).json({
          message: 'Forte returned non-parseable JSON',
          contentType,
          bodyPreview: rawBody.slice(0, 500),
        });
      }
    }

    // e.g. text/html from ALB/WAF — not a Forte API JSON error
    return res.status(forteRes.status).json({
      message:
        'Forte returned a non-JSON body (often an AWS load balancer or WAF HTML error page). Check bodyPreview and Forte/network access.',
      contentType,
      bodyPreview: rawBody.slice(0, 500),
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    console.log('[kyc/occ/start] Error', err);
    return res.status(500).json({ message });
  }
}
