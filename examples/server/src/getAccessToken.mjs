/**
 * OAuth2 client credentials against Forte. Adjust path/response shape per your tenant docs if different.
 */
export async function getAccessToken() {
  const base = process.env.FORTE_API_URL;
  console.log('getAccessToken', base);
  if (!base) {
    throw new Error('FORTE_API_URL is not set');
  }
  const res = await fetch(`${base}/auth/v1/oauth2/token`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      client_id: process.env.FORTE_CLIENT_ID,
      client_secret: process.env.FORTE_CLIENT_SECRET,
    }),
  });
  // console.log(`${base}/auth/v1/oauth2/token`);
  // console.log({client_id: process.env.FORTE_CLIENT_ID,
  //   client_secret: process.env.FORTE_CLIENT_SECRET});

    console.log('res',res);
  const json = await res.json();
  if (!res.ok) throw new Error(json?.message || `Token failed: ${res.status}`);
  return json.data.access_token;
}
