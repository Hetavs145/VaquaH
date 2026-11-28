import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import morgan from 'morgan';
import paymentRoutes from './routes/paymentRoutes.js';
import adminOrdersRouter from './routes/adminOrders.js';
import adminUsersRouter from './routes/adminUsers.js';
import offersRoutes from './routes/offersRoutes.js';
import chatbotRoutes from './routes/chatbotRoutes.js';
import voiceRoutes from './routes/voiceRoutes.js';
import healthRoutes from './routes/healthRoutes.js';

const app = express();
// Behind Vercel's proxy: req.ip = the visitor's address (Vercel sets X-Forwarded-For itself), used by per-IP limits
app.set('trust proxy', true);

const corsOrigins = [
  'http://localhost:3000',
  'http://127.0.0.1:3000',
  'http://localhost:5173',
  'http://127.0.0.1:5173',
  'http://localhost:8080',
  'http://127.0.0.1:8080',
  'http://localhost:8081',
  'http://127.0.0.1:8081',
  'https://www.vaquah.in',
  'https://vaquah.in',
  'https://vaqua-h-frontend.vercel.app',
  ...String(process.env.CORS_ORIGINS || '').split(',').map((s) => s.trim()).filter(Boolean),
];
// Vercel preview deployments of the frontend project
const PREVIEW_ORIGIN = /^https:\/\/vaqua-h-frontend-[a-z0-9-]+-hetavs-projects-846b5c6c\.vercel\.app$/;
const isAllowedOrigin = (origin) => corsOrigins.includes(origin) || PREVIEW_ORIGIN.test(origin);

const corsOptions = {
  // Only our own sites may call the API from a browser. Requests without an Origin header
  // (Razorpay webhooks, server-to-server, curl) aren't affected by CORS.
  origin: (origin, cb) => cb(null, !origin || isAllowedOrigin(origin)),
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization'],
  credentials: false,
};

app.use(cors(corsOptions));
app.options(/(.*)/, cors(corsOptions));
app.use(helmet());
// Keep the raw body too: the Razorpay webhook signature is computed over it
app.use(express.json({ limit: '1mb', verify: (req, _res, buf) => { req.rawBody = buf; } }));
app.use(morgan('dev'));

// Health
app.get('/', (_req, res) => res.json({ message: 'VaquaH API is running', status: 'success', timestamp: new Date().toISOString() }));
app.get('/health', (_req, res) => res.json({ status: 'healthy', timestamp: new Date().toISOString(), uptime: process.uptime() }));
app.get('/api/health', (_req, res) => res.json({ ok: true }));

// Routes
app.use('/api/payments', paymentRoutes);
app.use('/api/admin/orders', adminOrdersRouter);
app.use('/api/admin/users', adminUsersRouter);
app.use('/api/offers', offersRoutes);
app.use('/api/chat', chatbotRoutes);
app.use('/api/voice', voiceRoutes);
app.use('/api/health', healthRoutes);

// Initialize Services
import { initCleanupService } from './services/cleanupService.js';
import { initializeRAG } from './services/ragService.js';
import { initHealthMonitor } from './services/healthMonitor.js';
initCleanupService();
initHealthMonitor();

const PORT = process.env.PORT || 5001;
app.listen(PORT, async () => {
  console.log(`🚀 Server running on port ${PORT}`);
  // Build vector index after server starts (non-blocking for first request)
  await initializeRAG();
});
