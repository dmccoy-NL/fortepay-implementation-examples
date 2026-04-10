import { config as loadEnv } from 'dotenv';
import { fileURLToPath } from 'url';
import { dirname, resolve } from 'path';
import express from 'express';
import cors from 'cors';
import { postOccStart } from './src/controllers/kycOccController.mjs';
import { getWidgetManifest } from './src/controllers/widgetManifestController.mjs';

const __dirname = dirname(fileURLToPath(import.meta.url));
loadEnv({ path: resolve(__dirname, '.env.local') });
loadEnv({ path: resolve(__dirname, '.env') });

const app = express();
const port = Number(process.env.PORT ?? '3001');

app.use(cors({ origin: true, credentials: true }));
app.use(express.json());

app.post('/api/kyc/occ/start', postOccStart);
app.get('/api/widget/manifest', getWidgetManifest);

app.use(express.static(resolve(__dirname, '../web')));

app.listen(port, () => {
  console.log(`Forte widget example server listening on http://localhost:${port}`);
  console.log(`Open http://localhost:${port}/ for the static demo (configure .env.local first).`);
});
