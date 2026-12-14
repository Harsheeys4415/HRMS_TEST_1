import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT || 3000);
const IS_PROD = process.env.NODE_ENV === 'production';

// Load public Firebase config for ID token verification (no secret needed)
const firebaseConfigPath = path.resolve(__dirname, 'firebase-applet-config.json');
const firebaseConfig = fs.existsSync(firebaseConfigPath)
  ? JSON.parse(fs.readFileSync(firebaseConfigPath, 'utf-8'))
  : null;

interface VerifiedUser {
  uid: string;
  email: string;
  emailVerified: boolean;
}

async function verifyFirebaseBearerToken(authHeader: string | undefined): Promise<VerifiedUser | null> {
  if (!authHeader || !authHeader.startsWith('Bearer ')) return null;
  const idToken = authHeader.slice('Bearer '.length).trim();
  if (!idToken || !firebaseConfig?.apiKey) return null;

  try {
    const res = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(firebaseConfig.apiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken }),
      }
    );
    if (!res.ok) return null;
    const data = (await res.json()) as {
      users?: Array<{ localId?: string; email?: string; emailVerified?: boolean }>;
    };
    const user = data.users?.[0];
    if (!user?.localId || !user?.email || !user.emailVerified) return null;
    return {
      uid: user.localId,
      email: user.email.toLowerCase(),
      emailVerified: Boolean(user.emailVerified),
    };
  } catch {
    return null;
  }
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '1mb' }));

  // Health endpoint
  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      service: 'WorkPulse HRMS API',
      timezone: 'Asia/Kolkata',
      timestamp: new Date().toISOString(),
    });
  });

  // Authoritative server IST clock (never trust client clock for check-ins)
  app.get('/api/time/ist', (_req, res) => {
    const now = new Date();
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Asia/Kolkata',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
    }).formatToParts(now);

    const get = (type: string) => parts.find((p) => p.type === type)?.value ?? '00';
    const dateStr = `${get('year')}-${get('month')}-${get('day')}`;
    const hour = get('hour') === '24' ? '00' : get('hour');
    const minute = get('minute');
    const second = get('second');
    const timeStr = `${hour}:${minute}`;
    const hhmmss = `${hour}:${minute}:${second}`;

    res.json({
      timezone: 'Asia/Kolkata',
      iso: now.toISOString(),
      dateStr,
      timeStr,
      hhmmss,
      epochMs: now.getTime(),
    });
  });

  // RazorpayX Payroll non-secret configuration status
  app.get('/api/integrations/razorpayx/status', async (req, res) => {
    const user = await verifyFirebaseBearerToken(req.headers.authorization);
    if (!user) {
      return res.status(401).json({ error: 'Authentication required' });
    }

    const apiId = process.env.RAZORPAYX_PAYROLL_API_ID?.trim();
    const apiKey = process.env.RAZORPAYX_PAYROLL_API_KEY?.trim();
    const baseUrl = (process.env.RAZORPAYX_PAYROLL_BASE_URL || 'https://payroll.razorpay.com/api').trim();

    return res.json({
      provider: 'RazorpayX Payroll',
      configured: Boolean(apiId && apiKey),
      baseUrl,
      syncDirection: 'READ_ONLY_FROM_RAZORPAYX',
      requiredEnvVars: ['RAZORPAYX_PAYROLL_API_ID', 'RAZORPAYX_PAYROLL_API_KEY'],
      documentedAuthFormat: 'POST JSON body { auth: { id, key }, request: { type, "sub-type" }, data }',
      setupInstructions: [
        'Log in to RazorpayX Payroll Dashboard -> Settings -> API to generate your API ID and API Key.',
        'Configure RAZORPAYX_PAYROLL_API_ID and RAZORPAYX_PAYROLL_API_KEY in server environment secrets.',
        'Ensure your RazorpayX Payroll plan has API read access enabled for People and Attendance resources.',
      ],
    });
  });

  // RazorpayX Payroll Sync Adapter (never fabricates live attendance data)
  app.post('/api/integrations/razorpayx/sync', async (req, res) => {
    const user = await verifyFirebaseBearerToken(req.headers.authorization);
    if (!user) {
      return res.status(401).json({ error: 'Authentication required' });
    }

    const apiId = process.env.RAZORPAYX_PAYROLL_API_ID?.trim();
    const apiKey = process.env.RAZORPAYX_PAYROLL_API_KEY?.trim();
    const baseUrl = (process.env.RAZORPAYX_PAYROLL_BASE_URL || 'https://payroll.razorpay.com/api').trim();

    if (!apiId || !apiKey) {
      return res.json({
        ok: false,
        status: 'NOT_CONFIGURED',
        recordsSynced: 0,
        records: [],
        message:
          'RazorpayX Payroll API credentials are not configured on the server. Add RAZORPAYX_PAYROLL_API_ID and RAZORPAYX_PAYROLL_API_KEY to environment secrets.',
      });
    }

    const { fromDate, toDate } = (req.body || {}) as { fromDate?: string; toDate?: string };

    try {
      // Verified RazorpayX Payroll POST JSON structure: { auth: { id, key }, request: { type, "sub-type" }, data }
      const peopleResponse = await fetch(`${baseUrl}/people`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          auth: { id: apiId, key: apiKey },
          request: { type: 'people', 'sub-type': 'list' },
          data: {},
        }),
      });

      if (peopleResponse.status === 401 || peopleResponse.status === 403) {
        return res.json({
          ok: false,
          status: 'PERMISSION_REQUIRED',
          recordsSynced: 0,
          records: [],
          message: `RazorpayX Payroll API rejected authentication or lacks People/Attendance read permissions (HTTP ${peopleResponse.status}).`,
        });
      }

      const attendanceResponse = await fetch(`${baseUrl}/attendance`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          auth: { id: apiId, key: apiKey },
          request: { type: 'attendance', 'sub-type': 'list' },
          data: {
            from: fromDate,
            to: toDate,
          },
        }),
      });

      if (!attendanceResponse.ok) {
        const bodyText = await attendanceResponse.text().catch(() => '');
        return res.json({
          ok: false,
          status:
            attendanceResponse.status === 401 || attendanceResponse.status === 403 || attendanceResponse.status === 404
              ? 'PERMISSION_REQUIRED'
              : 'FAILED',
          recordsSynced: 0,
          records: [],
          message: `RazorpayX Payroll attendance endpoint returned HTTP ${attendanceResponse.status}. Partner attendance-read permissions or biometric integration (e.g., CAMS/Jibble) may be required on your RazorpayX account. ${bodyText.slice(0, 180)}`.trim(),
        });
      }

      const payload = (await attendanceResponse.json()) as {
        data?: Array<{
          employee_id?: string;
          email?: string;
          date?: string;
          check_in?: string;
          check_out?: string;
          status?: string;
        }>;
      };

      const rawRecords = Array.isArray(payload?.data) ? payload.data : [];
      return res.json({
        ok: true,
        status: 'SUCCESS',
        recordsSynced: rawRecords.length,
        records: rawRecords,
        message: `Retrieved ${rawRecords.length} attendance records from RazorpayX Payroll.`,
      });
    } catch (err) {
      return res.json({
        ok: false,
        status: 'FAILED',
        recordsSynced: 0,
        records: [],
        message: `RazorpayX Payroll network request failed: ${err instanceof Error ? err.message : 'Unknown error'}`,
      });
    }
  });

  // Frontend serving (Vite dev middleware in dev, static dist in production)
  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`WorkPulse HRMS server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start WorkPulse HRMS server:', err);
  process.exit(1);
});
